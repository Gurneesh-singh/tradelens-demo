"use server";

import { AuthError, loginUser, logoutUser, registerUser } from "@/auth";

export type AuthResult = { ok: true } | { ok: false; message: string };

function authFailure(error: unknown): AuthResult {
  if (error instanceof AuthError) return { ok: false, message: error.message };
  console.error("Authentication failed", error);
  return { ok: false, message: "TradeLens could not complete that request. Please try again." };
}

export async function loginAction(input: { username: string; password: string }): Promise<AuthResult> {
  try {
    await loginUser(input.username, input.password);
    return { ok: true };
  } catch (error) {
    return authFailure(error);
  }
}

export async function registerAction(input: { displayName: string; username: string; password: string }): Promise<AuthResult> {
  try {
    await registerUser(input);
    return { ok: true };
  } catch (error) {
    return authFailure(error);
  }
}

export async function logoutAction(): Promise<void> {
  await logoutUser();
}
