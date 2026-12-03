import { createClient, type Client } from "@libsql/client";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CompletedTradeInput } from "../domain/trades/completed-trade";
import { createCompletedTrade, ensureDemoWorkspace, listCompletedTrades } from "./completed-trades";

let client: Client;

async function removeTestFile(filePath: string) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rm(filePath, { force: true });
      return;
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EBUSY") throw error;
      if (attempt === 4) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
}

const input: CompletedTradeInput = {
  account: "actual",
  instrument: "stock",
  symbol: "TCS",
  underlying: "",
  expiry: "",
  strike: "",
  lotSize: "",
  optionType: "CE",
  direction: "long",
  quantity: "4",
  entryPrice: "100",
  exitPrice: "120",
  charges: "2.75",
  entryTime: "2026-10-25T10:15",
  exitTime: "2026-10-25T11:05",
  reason: "Accepted fixture",
  reflection: "Stayed with the plan",
};

async function migrate(target: Client) {
  const migrationOne = await readFile(new URL("../../migrations/0001_foundation.sql", import.meta.url), "utf8");
  const migrationTwo = await readFile(new URL("../../migrations/0002_completed_trades.sql", import.meta.url), "utf8");
  await target.executeMultiple(migrationOne);
  await target.executeMultiple(migrationTwo);
}

beforeEach(async () => {
  client = createClient({ url: "file::memory:" });
  await migrate(client);
  await ensureDemoWorkspace(client);
});

afterEach(() => {
  client.close();
});

describe("completed trade persistence", () => {
  it("seeds the fictional user and keeps actual and simulation queries separate", async () => {
    expect(await listCompletedTrades(client, "actual")).toHaveLength(3);
    expect(await listCompletedTrades(client, "simulation")).toHaveLength(1);
  });

  it("stores a completed trade as paired fills with exact paise and notes", async () => {
    const saved = await createCompletedTrade(client, input);
    expect(saved).toMatchObject({ account: "actual", symbol: "TCS", grossPaise: 8_000, netPaise: 7_725, evidence: "Plan and reflection" });

    const stored = await client.execute({
      sql: `SELECT f.side, f.price_paise, f.charges_paise, ct.entry_reason, ct.reflection
        FROM completed_trades ct JOIN fills f ON f.id IN (ct.entry_fill_id, ct.exit_fill_id)
        WHERE ct.id = ? ORDER BY f.executed_at_utc`,
      args: [saved.id],
    });
    expect(stored.rows.map((row) => ({ side: row.side, price: Number(row.price_paise), charges: Number(row.charges_paise) }))).toEqual([
      { side: "buy", price: 10_000, charges: 137 },
      { side: "sell", price: 12_000, charges: 138 },
    ]);
    expect(stored.rows[0]).toMatchObject({ entry_reason: "Accepted fixture", reflection: "Stayed with the plan" });
    expect(await listCompletedTrades(client, "simulation")).toHaveLength(1);
  });

  it("reloads the saved trade from the database after opening a fresh client", async () => {
    const databasePath = path.join(tmpdir(), `tradelens-checkpoint-2-${randomUUID()}.db`);
    let diskClient = createClient({ url: `file:${databasePath}` });
    try {
      await migrate(diskClient);
      await ensureDemoWorkspace(diskClient);
      const saved = await createCompletedTrade(diskClient, input);
      diskClient.close();
      diskClient = createClient({ url: `file:${databasePath}` });

      const reloaded = await listCompletedTrades(diskClient, "actual");
      expect(reloaded.find((trade) => trade.id === saved.id)).toEqual(saved);
    } finally {
      diskClient.close();
      await removeTestFile(databasePath);
      await removeTestFile(`${databasePath}-shm`);
      await removeTestFile(`${databasePath}-wal`);
    }
  });
});
