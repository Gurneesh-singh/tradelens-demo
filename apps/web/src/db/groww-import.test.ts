import { createClient, type Client } from "@libsql/client";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { ensureDemoWorkspace, listPositions } from "./positions";
import { importGrowwWorkbook, inspectGrowwWorkbook, listGrowwImportHistory } from "./groww-import";
import { parseGrowwPnlWorkbook } from "../domain/imports/groww-pnl";

let client: Client;

async function migrate(target: Client) {
  for (const name of ["0001_foundation.sql", "0002_completed_trades.sql", "0003_positions.sql", "0004_groww_imports.sql", "0005_remove_demo_positions.sql", "0006_review_queue.sql", "0009_allow_unknown_option_lot_size.sql"]) {
    await target.executeMultiple(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
  }
}

function workbookBytes(): Uint8Array {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [], [], [], ["P&L Statement for stocks from 01-04-2026 TO 25-10-2026"],
    [], [], [], ["P&L"], ["Realised P&L", 100], ["Unrealised P&L", 20],
    [], ["Charges"], ["Brokerage", 5], ["Total", 5], [],
    ["Stock name", "ISIN", "Quantity", "Buy date", "Buy price", "Buy value", "Sell date", "Sell price", "Sell value", "Realised P&L", "Remark"],
    ["Example Industries", "INE000000001", 2, "01-04-2026", 100, 200, "01-04-2026", 150, 300, 100, "Intraday trade"],
    ["Unrealised trades"], [],
    ["Stock name", "ISIN", "Quantity", "Buy date", "Buy price", "Buy value", "Closing date", "Closing price", "Closing value", "Unrealised P&L", "Remark"],
    ["Open Example", "INE000000002", 1, "03-04-2026", 50, 50, "25-10-2026", 70, 70, 20, ""],
    ["Disclaimer: "],
  ]), "Trade Level");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [], [], ["Stock name", "ISIN", "Quantity", "Avg Buy price", "Buy value", "Avg Sell price", "Sell value", "Realised P&L", "Realised P&L %"],
    ["Example Industries", "INE000000001", 2, 100, 200, 150, 300, 100, 50],
    ["Total"], [], ["Unrealised (Holdings as on 25-10-2026)"], [],
    ["Stock name", "ISIN", "Quantity", "Avg Buy price", "Buy value", "Closing price", "Closing value", "Unrealised P&L", "Unrealised P&L %"],
    ["Open Example", "INE000000002", 1, 50, 50, 70, 70, 20, 40],
    ["Total"],
  ]), "Scrip Level");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

function fnoWorkbookBytes(): Uint8Array {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [], [], [], [], ["P&L Statement for Futures & Options from 19 Oct 2026 to 17 Nov 2026"],
    [], ["Summary"], [], ["Realised P&L"], ["Futures", 0], ["Options", 100], ["Total", 100],
    [], ["Charges"], ["Brokerage", 5], ["Total", 5], [],
    ["Realised trades (trade level)"], [], ["Futures"],
    ["Scrip Name", "Quantity", "Buy Date", "Buy Price", "Buy Value", "Sell Date", "Sell Price", "Sell Value", "Realized P&L"],
    [], ["Options"],
    ["Scrip Name", "Quantity", "Buy Date", "Buy Price", "Buy Value", "Sell Date", "Sell Price", "Sell Value", "Realized P&L"],
    ["NIFTY 03 NOV 26 22700 Call", 2, "19 Oct 2026", 100, 200, "19 Oct 2026", 150, 300, 100],
    [], ["Disclaimer:"],
  ]), "Trade Level");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Realised trades (contract level)"], [], ["Futures"],
    ["Scrip Name", "Quantity", "Avg Buy Price", "Buy Value", "Avg Sell Price", "Sell Value", "Realized P&L"],
    ["Total", null, null, 0, null, 0, 0], [], ["Options"],
    ["Scrip Name", "Quantity", "Avg Buy Price", "Buy Value", "Avg Sell Price", "Sell Value", "Realized P&L"],
    ["NIFTY 03 NOV 26 22700 Call", 2, 100, 200, 150, 300, 100],
    ["Total", null, null, 200, null, 300, 100],
  ]), "Contract Level");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

beforeEach(async () => {
  client = createClient({ url: "file::memory:" });
  await migrate(client);
  await ensureDemoWorkspace(client);
});

afterEach(() => client.close());

describe("Groww database import", () => {
  it("imports reviewed rows atomically and keeps date-only and broker metadata", async () => {
    const bytes = workbookBytes();
    const summary = await importGrowwWorkbook(client, bytes, "groww.xlsx", { "17": "long" });
    expect(summary).toMatchObject({ total: 2, imported: 2, updated: 0, skipped: 0, alreadyImported: false });

    const actual = await listPositions(client, "actual");
    expect(actual).toHaveLength(2);
    expect(actual.find((position) => position.displayName === "Example Industries")).toMatchObject({
      status: "closed", direction: "long", entryTimePrecision: "date", exitTimePrecision: "date", reportedPnlPaise: 10_000, chargesPaise: null, reviewStatus: "not_requested",
    });
    expect(actual.find((position) => position.displayName === "Open Example")).toMatchObject({ status: "open", reportedPnlPaise: 2_000, exitPricePaise: null });
  });

  it("does not duplicate a workbook that was already imported", async () => {
    const bytes = workbookBytes();
    const before = await inspectGrowwWorkbook(client, bytes, "groww.xlsx");
    expect(before.plan).toMatchObject({ added: 2, updated: 0, skipped: 0, conflicts: 0, alreadyImported: false });
    await importGrowwWorkbook(client, bytes, "groww.xlsx", { "17": "long" });
    const after = await inspectGrowwWorkbook(client, bytes, "renamed.xlsx");
    expect(after.plan).toMatchObject({ added: 0, updated: 0, skipped: 2, conflicts: 0, alreadyImported: true });
    const repeated = await importGrowwWorkbook(client, bytes, "renamed.xlsx", {});
    expect(repeated).toMatchObject({ imported: 0, updated: 0, skipped: 2, alreadyImported: true });
    expect(await listPositions(client, "actual")).toHaveLength(2);
    const history = await listGrowwImportHistory(client);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ fileName: "groww.xlsx", sourceRows: 2, importedPositions: 2, updatedPositions: 0, skippedPositions: 0, totalChargesPaise: 500 });
  });

  it("requires a direction for an ambiguous intraday row before opening a transaction", async () => {
    await expect(importGrowwWorkbook(client, workbookBytes(), "groww.xlsx", {})).rejects.toThrow(/choose long or short/i);
    const imports = await client.execute("SELECT COUNT(*) AS total FROM broker_imports");
    expect(Number(imports.rows[0].total)).toBe(0);
  });

  it("stores a reviewed short with the sell execution as entry and buy execution as exit", async () => {
    await importGrowwWorkbook(client, workbookBytes(), "groww.xlsx", { "17": "short" });
    const actual = await listPositions(client, "actual");
    const position = actual.find((item) => item.displayName === "Example Industries");
    expect(position).toMatchObject({
      direction: "short",
      entryPricePaise: 15_000,
      exitPricePaise: 10_000,
      grossPaise: 10_000,
      reportedPnlPaise: 10_000,
    });
  });

  it("imports an F&O contract through the shared transaction and blocks an exact repeat", async () => {
    const bytes = fnoWorkbookBytes();
    const preview = parseGrowwPnlWorkbook(bytes, "fno.xlsx");
    const reviewRow = preview.positions.find((position) => position.needsDirectionReview)!.sourceRow;
    await expect(importGrowwWorkbook(client, bytes, "fno.xlsx", {})).rejects.toThrow(/choose long or short/i);
    const summary = await importGrowwWorkbook(client, bytes, "fno.xlsx", { [String(reviewRow)]: "short" });
    expect(summary).toMatchObject({ total: 1, imported: 1, updated: 0, skipped: 0, alreadyImported: false });

    const actual = await listPositions(client, "actual");
    expect(actual).toHaveLength(1);
    expect(actual[0]).toMatchObject({
      instrument: "option",
      displayName: "NIFTY 03 NOV 26 22700 Call",
      underlying: "NIFTY",
      expiry: "2026-11-03",
      strikePaise: 2_270_000,
      optionType: "call",
      lotSize: null,
      direction: "short",
      entryPricePaise: 15_000,
      exitPricePaise: 10_000,
      grossPaise: 10_000,
      reportedPnlPaise: 10_000,
      reviewStatus: "not_requested",
    });
    const history = await listGrowwImportHistory(client);
    expect(history[0]).toMatchObject({ reportType: "fno", sourceRows: 1, importedPositions: 1, totalChargesPaise: 500 });

    const repeated = await importGrowwWorkbook(client, bytes, "renamed-fno.xlsx", {});
    expect(repeated).toMatchObject({ imported: 0, updated: 0, skipped: 1, alreadyImported: true });
    expect(await listPositions(client, "actual")).toHaveLength(1);
  });

  const suppliedSamplePath = process.env.GROWW_SAMPLE_PATH;
  if (suppliedSamplePath) {
    it("imports the supplied real Groww export without losing any source lots", async () => {
      const bytes = new Uint8Array(readFileSync(suppliedSamplePath));
      const preview = parseGrowwPnlWorkbook(bytes, "sample.xlsx");
      const choices = Object.fromEntries(preview.positions.filter((position) => position.needsDirectionReview).map((position) => [String(position.sourceRow), "long" as const]));
      const summary = await importGrowwWorkbook(client, bytes, "sample.xlsx", choices);
      expect(summary).toMatchObject({ total: 75, imported: 75, updated: 0, skipped: 0 });
      const importedRows = await client.execute("SELECT COUNT(*) AS total FROM broker_import_rows");
      expect(Number(importedRows.rows[0].total)).toBe(75);
    });
  }

  const suppliedFnoSamplePath = process.env.GROWW_FNO_SAMPLE_PATH;
  if (suppliedFnoSamplePath) {
    it("imports every lot from the supplied real Groww F&O export", async () => {
      const bytes = new Uint8Array(readFileSync(suppliedFnoSamplePath));
      const preview = parseGrowwPnlWorkbook(bytes, "fno-sample.xlsx");
      const choices = Object.fromEntries(preview.positions.filter((position) => position.needsDirectionReview).map((position) => [String(position.sourceRow), "long" as const]));
      const summary = await importGrowwWorkbook(client, bytes, "fno-sample.xlsx", choices);
      expect(summary).toMatchObject({ total: 38, imported: 38, updated: 0, skipped: 0 });
      const importedRows = await client.execute("SELECT COUNT(*) AS total FROM broker_import_rows");
      const optionInstruments = await client.execute("SELECT COUNT(*) AS total FROM instruments WHERE instrument_type = 'option'");
      expect(Number(importedRows.rows[0].total)).toBe(38);
      expect(Number(optionInstruments.rows[0].total)).toBe(26);
    });
  }
});
