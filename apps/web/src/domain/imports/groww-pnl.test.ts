import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { GrowwImportError, parseGrowwPnlWorkbook } from "./groww-pnl";

const realisedHeaders = ["Stock name", "ISIN", "Quantity", "Buy date", "Buy price", "Buy value", "Sell date", "Sell price", "Sell value", "Realised P&L", "Remark"];
const unrealisedHeaders = ["Stock name", "ISIN", "Quantity", "Buy date", "Buy price", "Buy value", "Closing date", "Closing price", "Closing value", "Unrealised P&L", "Remark"];
const realisedScripHeaders = ["Stock name", "ISIN", "Quantity", "Avg Buy price", "Buy value", "Avg Sell price", "Sell value", "Realised P&L", "Realised P&L %"];
const unrealisedScripHeaders = ["Stock name", "ISIN", "Quantity", "Avg Buy price", "Buy value", "Closing price", "Closing value", "Unrealised P&L", "Unrealised P&L %"];

function workbookBytes({ duplicateOpen = false, includeScrip = true } = {}): Uint8Array {
  const workbook = XLSX.utils.book_new();
  const tradeRows = [
    [], [], [], ["P&L Statement for stocks from 01-04-2026 TO 25-10-2026"],
    [], [], [], ["P&L"], ["Realised P&L", 100], ["Unrealised P&L", duplicateOpen ? 40 : 20],
    [], ["Charges"], ["Brokerage", 5], ["Total", 5], [],
    realisedHeaders,
    ["Example Industries", "INE000000001", 2, "01-04-2026", 100, 200, "02-04-2026", 150, 300, 100, "Intraday trade"],
    ["Unrealised trades"], [], unrealisedHeaders,
    ["Open Example", "INE000000002", 1, "03-04-2026", 50, 50, "25-10-2026", 70, 70, 20, ""],
    ...(duplicateOpen ? [["Open Example", "INE000000002", 1, "03-04-2026", 50, 50, "25-10-2026", 70, 70, 20, ""]] : []),
    ["Disclaimer: "], ["Report values are supplied by the broker."],
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(tradeRows), "Trade Level");
  if (includeScrip) {
    const scripRows = [
      [], [], realisedScripHeaders,
      ["Example Industries", "INE000000001", 2, 100, 200, 150, 300, 100, 50],
      ["Total"], [], ["Unrealised (Holdings as on 25-10-2026)"], [],
      unrealisedScripHeaders,
      ["Open Example", "INE000000002", duplicateOpen ? 2 : 1, 50, duplicateOpen ? 100 : 50, 70, duplicateOpen ? 140 : 70, duplicateOpen ? 40 : 20, 40],
      ["Total"],
    ];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(scripRows), "Scrip Level");
  }
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

describe("Groww Stocks P&L preview", () => {
  it("maps realised and unrealised lots and reconciles the workbook", () => {
    const preview = parseGrowwPnlWorkbook(workbookBytes(), "groww.xlsx");
    expect(preview.ready).toBe(true);
    expect(preview.totalPositions).toBe(2);
    expect(preview.closedPositions).toBe(1);
    expect(preview.openPositions).toBe(1);
    expect(preview.needsReview).toBe(1);
    expect(preview.totalChargesPaise).toBe(500);
    expect(preview.reportType).toBe("stocks");
    expect(preview.reconciliation).toEqual({ tradeToSummary: true, reportTotals: true, chargeBreakdown: true });
    expect(preview.positions[0]).toMatchObject({ status: "closed", quantity: 2, entryPricePaise: 10_000, exitPricePaise: 15_000, reportedPnlPaise: 10_000 });
    expect(preview.positions[1]).toMatchObject({ status: "open", exitDate: null, exitPricePaise: null, reportedPnlPaise: 2_000 });
  });

  it("retains identical source lots when the scrip summary confirms them", () => {
    const preview = parseGrowwPnlWorkbook(workbookBytes({ duplicateOpen: true }), "groww.xlsx");
    expect(preview.ready).toBe(true);
    expect(preview.totalPositions).toBe(3);
    expect(preview.identicalRowsRetained).toBe(1);
    expect(preview.warnings.some((warning) => warning.includes("identical source row"))).toBe(true);
  });

  it("rejects a workbook without both required Groww sheets", () => {
    expect(() => parseGrowwPnlWorkbook(workbookBytes({ includeScrip: false }), "groww.xlsx"))
      .toThrowError(GrowwImportError);
  });

  const suppliedSamplePath = process.env.GROWW_SAMPLE_PATH;
  if (suppliedSamplePath) {
    it("parses the supplied real Groww export", () => {
      const preview = parseGrowwPnlWorkbook(new Uint8Array(readFileSync(suppliedSamplePath)), "sample.xlsx");
      expect(preview.ready).toBe(true);
      expect(preview.totalPositions).toBeGreaterThan(0);
      expect(preview.reconciliation).toEqual({ tradeToSummary: true, reportTotals: true, chargeBreakdown: true });
    });
  }
});

function fnoWorkbookBytes({ futuresPnl = 0 } = {}): Uint8Array {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [], [], [], [], ["P&L Statement for Futures & Options from 19 Oct 2026 to 17 Nov 2026"],
    [], ["Summary"], [], ["Realised P&L"], ["Futures", futuresPnl], ["Options", 150], ["Total", 150 + futuresPnl],
    [], ["Charges"], ["Brokerage", 5], ["Total GST", 0.9], ["Total", 5.9], [],
    ["Realised trades (trade level)"], [], ["Futures"],
    ["Scrip Name", "Quantity", "Buy Date", "Buy Price", "Buy Value", "Sell Date", "Sell Price", "Sell Value", "Realized P&L"],
    ...(futuresPnl ? [["NIFTY FUT", 1, "19 Oct 2026", 100, 100, "20 Oct 2026", 110, 110, futuresPnl]] : [[]]),
    ["Options"],
    ["Scrip Name", "Quantity", "Buy Date", "Buy Price", "Buy Value", "Sell Date", "Sell Price", "Sell Value", "Realized P&L"],
    ["NIFTY 03 NOV 26 22700 Call", 2, "19 Oct 2026", 100, 200, "20 Oct 2026", 150, 300, 100],
    ["NIFTY 03 NOV 26 22700 Call", 2, "21 Oct 2026", 120, 240, "21 Oct 2026", 145, 290, 50],
    [], ["Disclaimer:"], ["Report values are supplied by the broker."],
  ]), "Trade Level");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Realised trades (contract level)"], [], ["Futures"],
    ["Scrip Name", "Quantity", "Avg Buy Price", "Buy Value", "Avg Sell Price", "Sell Value", "Realized P&L"],
    ["Total", null, null, futuresPnl ? 100 : 0, null, futuresPnl ? 110 : 0, futuresPnl],
    [], ["Options"],
    ["Scrip Name", "Quantity", "Avg Buy Price", "Buy Value", "Avg Sell Price", "Sell Value", "Realized P&L"],
    ["NIFTY 03 NOV 26 22700 Call", 4, 110, 440, 147.5, 590, 150],
    ["Total", null, null, 440, null, 590, 150],
  ]), "Contract Level");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

describe("Groww F&O P&L preview", () => {
  it("maps option contracts, reconciles totals and flags same-day direction", () => {
    const preview = parseGrowwPnlWorkbook(fnoWorkbookBytes(), "fno.xlsx");
    expect(preview).toMatchObject({
      reportType: "fno",
      summarySheetName: "Contract Level",
      ready: true,
      totalPositions: 2,
      closedPositions: 2,
      openPositions: 0,
      distinctInstruments: 1,
      needsReview: 1,
      totalChargesPaise: 590,
      reconciliation: { tradeToSummary: true, reportTotals: true, chargeBreakdown: true },
    });
    expect(preview.positions[0]).toMatchObject({
      instrumentType: "option",
      underlyingSymbol: "NIFTY",
      expiryDate: "2026-11-03",
      strikePaise: 2_270_000,
      optionType: "call",
      inferredDirection: "long",
      needsDirectionReview: false,
    });
    expect(preview.positions[1]).toMatchObject({ inferredDirection: null, needsDirectionReview: true });
  });

  it("rejects futures rather than silently dropping them", () => {
    expect(() => parseGrowwPnlWorkbook(fnoWorkbookBytes({ futuresPnl: 10 }), "fno.xlsx"))
      .toThrow(/supports realised options only/i);
  });

  const suppliedFnoSamplePath = process.env.GROWW_FNO_SAMPLE_PATH;
  if (suppliedFnoSamplePath) {
    it("parses and reconciles the supplied real Groww F&O export", () => {
      const preview = parseGrowwPnlWorkbook(new Uint8Array(readFileSync(suppliedFnoSamplePath)), "fno-sample.xlsx");
      expect(preview).toMatchObject({
        reportType: "fno",
        ready: true,
        totalPositions: 38,
        closedPositions: 38,
        openPositions: 0,
        distinctInstruments: 26,
        needsReview: 19,
        totalChargesPaise: 251_754,
        reconciliation: { tradeToSummary: true, reportTotals: true, chargeBreakdown: true },
      });
    });
  }
});
