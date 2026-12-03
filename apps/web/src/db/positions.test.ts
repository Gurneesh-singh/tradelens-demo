import { createClient, type Client } from "@libsql/client";
import { readFile } from "node:fs/promises";
import { beforeEach, afterEach, describe, expect, it } from "vitest";
import type { PositionInput } from "../domain/trades/position";
import { createPosition, ensureDemoWorkspace, listPositions, setPositionReviewStatus, updatePosition } from "./positions";

let client: Client;

async function migrate(target: Client) {
  for (const name of ["0001_foundation.sql", "0002_completed_trades.sql", "0003_positions.sql", "0004_groww_imports.sql", "0005_remove_demo_positions.sql", "0006_review_queue.sql", "0007_auth_sessions.sql", "0008_legacy_demo_login.sql"]) {
    await target.executeMultiple(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
  }
}

const openInput: PositionInput = {
  account: "actual", status: "open", instrument: "stock", symbol: "TCS", underlying: "", expiry: "", strike: "", lotSize: "", optionType: "CE",
  direction: "long", quantity: "4", entryPrice: "100", exitPrice: "", charges: "2.75", entryTime: "2026-10-25T10:15", exitTime: "",
  reason: "Accepted fixture", reflection: "",
};

beforeEach(async () => {
  client = createClient({ url: "file::memory:" });
  await migrate(client);
  await ensureDemoWorkspace(client);
});

afterEach(() => client.close());

describe("position persistence", () => {
  it("keeps actual and simulation positions separate", async () => {
    expect(await listPositions(client, "actual")).toHaveLength(0);
    expect(await listPositions(client, "simulation")).toHaveLength(0);
  });

  it("keeps positions isolated between signed-in users", async () => {
    const otherUserId = "user-two";
    const createdAt = new Date().toISOString();
    await client.batch([
      { sql: "INSERT INTO users (id, email, display_name, password_hash, created_at_utc) VALUES (?, ?, ?, ?, ?)", args: [otherUserId, "user-two@local.tradelens", "User Two", "test-hash", createdAt] },
      { sql: "INSERT INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, 'Actual trading', 'actual', 'INR', ?)", args: ["user-two-actual", otherUserId, createdAt] },
      { sql: "INSERT INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, 'Market replay', 'simulation', 'INR', ?)", args: ["user-two-simulation", otherUserId, createdAt] },
    ], "write");

    const saved = await createPosition(client, openInput, otherUserId);
    expect(await listPositions(client, "actual")).toHaveLength(0);
    expect(await listPositions(client, "actual", otherUserId)).toHaveLength(1);
    await expect(updatePosition(client, saved.id, { ...openInput, quantity: "5" })).rejects.toThrow(/no longer exists/i);
  });

  it("stores an open position with one entry fill and no realised result", async () => {
    const saved = await createPosition(client, openInput);
    expect(saved).toMatchObject({ status: "open", symbol: "TCS", grossPaise: null, netPaise: null, exitPricePaise: null, reviewStatus: "complete" });
    const fills = await client.execute({ sql: "SELECT role FROM position_fills WHERE position_id = ?", args: [saved.id] });
    expect(fills.rows.map((row) => row.role)).toEqual(["entry"]);
  });

  it("closes an open position by adding an exit fill and recalculating P&L", async () => {
    const open = await createPosition(client, openInput);
    const closed = await updatePosition(client, open.id, { ...openInput, status: "closed", exitPrice: "120", exitTime: "2026-10-25T11:05", reflection: "Closed to plan" });
    expect(closed).toMatchObject({ status: "closed", grossPaise: 8_000, netPaise: 7_725, reflection: "Closed to plan" });
    const fills = await client.execute({ sql: "SELECT role FROM position_fills WHERE position_id = ? ORDER BY role", args: [open.id] });
    expect(fills.rows.map((row) => row.role)).toEqual(["entry", "exit"]);
  });

  it("edits a closed position in place and does not allow reopening", async () => {
    const open = await createPosition(client, openInput);
    const closedInput: PositionInput = { ...openInput, status: "closed", exitPrice: "120", exitTime: "2026-10-25T11:05" };
    const closed = await updatePosition(client, open.id, closedInput);
    const corrected = await updatePosition(client, closed.id, { ...closedInput, exitPrice: "125", charges: "3" });
    expect(corrected).toMatchObject({ grossPaise: 10_000, netPaise: 9_700 });
    const count = await client.execute({ sql: "SELECT COUNT(*) AS total FROM position_fills WHERE position_id = ?", args: [closed.id] });
    expect(Number(count.rows[0].total)).toBe(2);
    await expect(updatePosition(client, closed.id, openInput)).rejects.toThrow(/cannot be reopened/i);
  });

  it("keeps manual review optional at entry while recording deliberate skips and later evidence", async () => {
    const saved = await createPosition(client, { ...openInput, reason: "" });
    expect(saved.reviewStatus).toBe("pending");

    const skipped = await setPositionReviewStatus(client, saved.id, "skip");
    expect(skipped.reviewStatus).toBe("skipped");

    const unrelatedEdit = await updatePosition(client, saved.id, { ...openInput, reason: "", quantity: "5" });
    expect(unrelatedEdit.reviewStatus).toBe("skipped");

    const reviewedOpen = await updatePosition(client, saved.id, { ...openInput, quantity: "5", reason: "Breakout with volume" });
    expect(reviewedOpen.reviewStatus).toBe("complete");

    const closedWithoutReflection = await updatePosition(client, saved.id, { ...openInput, quantity: "5", reason: "Breakout with volume", status: "closed", exitPrice: "120", exitTime: "2026-10-25T11:05" });
    expect(closedWithoutReflection.reviewStatus).toBe("pending");

    const completed = await updatePosition(client, saved.id, { ...openInput, quantity: "5", reason: "Breakout with volume", status: "closed", exitPrice: "120", exitTime: "2026-10-25T11:05", reflection: "Followed the exit plan" });
    expect(completed.reviewStatus).toBe("complete");
  });
});
