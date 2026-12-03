import "server-only";

import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { client } from "@/db/client";

const sessionCookie = "tradelens_session";
const sessionSeconds = 60 * 60 * 24 * 7;

export type AuthUser = { id: string; username: string; displayName: string };

export class AuthError extends Error {}

function normalizeUsername(value: string): string {
  const username = value.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    throw new AuthError("Username must be 3–30 characters using letters, numbers, dots, underscores or hyphens.");
  }
  return username;
}

function localEmail(username: string): string {
  return `${username}@local.tradelens`;
}

function usernameFromEmail(email: string): string {
  return email.endsWith("@local.tradelens") ? email.slice(0, -"@local.tradelens".length) : email;
}

function validatePassword(password: string): void {
  if (password.length < 6 || password.length > 128) throw new AuthError("Password must be between 6 and 128 characters.");
}

export function hashPassword(password: string): string {
  validatePassword(password);
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [method, saltHex, expectedHex] = encoded.split("$");
  if (method !== "scrypt" || !saltHex || !expectedHex) return false;
  try {
    const expected = Buffer.from(expectedHex, "hex");
    const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function sessionId(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function issueSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const now = new Date();
  const expires = new Date(now.getTime() + sessionSeconds * 1000);
  await client.execute({
    sql: "INSERT INTO sessions (id, user_id, expires_at_utc, created_at_utc) VALUES (?, ?, ?, ?)",
    args: [sessionId(token), userId, expires.toISOString(), now.toISOString()],
  });
  const store = await cookies();
  store.set(sessionCookie, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionSeconds,
  });
}

export async function registerUser(input: { displayName: string; username: string; password: string }): Promise<AuthUser> {
  const displayName = input.displayName.trim();
  if (displayName.length < 2 || displayName.length > 50) throw new AuthError("Name must be between 2 and 50 characters.");
  const username = normalizeUsername(input.username);
  const passwordHash = hashPassword(input.password);
  const id = randomUUID();
  const createdAtUtc = new Date().toISOString();
  const transaction = await client.transaction("write");
  try {
    await transaction.execute({
      sql: "INSERT INTO users (id, email, display_name, password_hash, created_at_utc) VALUES (?, ?, ?, ?, ?)",
      args: [id, localEmail(username), displayName, passwordHash, createdAtUtc],
    });
    await transaction.execute({
      sql: "INSERT INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, 'Actual trading', 'actual', 'INR', ?)",
      args: [randomUUID(), id, createdAtUtc],
    });
    await transaction.execute({
      sql: "INSERT INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, 'Market replay', 'simulation', 'INR', ?)",
      args: [randomUUID(), id, createdAtUtc],
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    if (error instanceof Error && /unique/i.test(error.message)) throw new AuthError("That username is already in use.");
    throw error;
  } finally {
    transaction.close();
  }
  await issueSession(id);
  return { id, username, displayName };
}

export async function loginUser(usernameInput: string, password: string): Promise<AuthUser> {
  const username = normalizeUsername(usernameInput);
  const result = await client.execute({
    sql: "SELECT id, email, display_name, password_hash FROM users WHERE email = ? LIMIT 1",
    args: [localEmail(username)],
  });
  const row = result.rows[0];
  if (!row || !verifyPassword(password, String(row.password_hash))) throw new AuthError("Username or password is incorrect.");
  const user = { id: String(row.id), username: usernameFromEmail(String(row.email)), displayName: String(row.display_name) };
  await issueSession(user.id);
  return user;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;
  const result = await client.execute({
    sql: `SELECT u.id, u.email, u.display_name
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at_utc > ? LIMIT 1`,
    args: [sessionId(token), new Date().toISOString()],
  });
  const row = result.rows[0];
  if (!row) return null;
  return { id: String(row.id), username: usernameFromEmail(String(row.email)), displayName: String(row.display_name) };
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Your session has ended. Sign in again.");
  return user;
}

export async function logoutUser(): Promise<void> {
  const store = await cookies();
  const token = store.get(sessionCookie)?.value;
  if (token) await client.execute({ sql: "DELETE FROM sessions WHERE id = ?", args: [sessionId(token)] });
  store.delete(sessionCookie);
}
