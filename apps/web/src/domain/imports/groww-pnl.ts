import * as XLSX from "xlsx";

type Cell = string | number | boolean | Date | null | undefined;
type Row = Cell[];

export type GrowwPreviewPosition = {
  sourceRow: number;
  status: "open" | "closed";
  stockName: string;
  instrumentType: "stock" | "option";
  isin: string | null;
  underlyingSymbol: string | null;
  expiryDate: string | null;
  strikePaise: number | null;
  optionType: "call" | "put" | null;
  lotSize: number | null;
  quantity: number;
  entryDate: string;
  exitDate: string | null;
  entryPricePaise: number;
  exitPricePaise: number | null;
  reportedPnlPaise: number;
  remark: string | null;
  needsDirectionReview: boolean;
  inferredDirection: "long" | "short" | null;
};

export type GrowwImportPreview = {
  reportType: "stocks" | "fno";
  summarySheetName: "Scrip Level" | "Contract Level";
  fileName: string;
  period: { from: string; to: string };
  totalPositions: number;
  closedPositions: number;
  openPositions: number;
  distinctInstruments: number;
  needsReview: number;
  identicalRowsRetained: number;
  totalChargesPaise: number;
  ready: boolean;
  reconciliation: {
    tradeToSummary: boolean;
    reportTotals: boolean;
    chargeBreakdown: boolean;
  };
  warnings: string[];
  blockingIssues: string[];
  positions: GrowwPreviewPosition[];
};

export class GrowwImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GrowwImportError";
  }
}

const realisedTradeHeaders = [
  "Stock name", "ISIN", "Quantity", "Buy date", "Buy price", "Buy value",
  "Sell date", "Sell price", "Sell value", "Realised P&L", "Remark",
];
const unrealisedTradeHeaders = [
  "Stock name", "ISIN", "Quantity", "Buy date", "Buy price", "Buy value",
  "Closing date", "Closing price", "Closing value", "Unrealised P&L", "Remark",
];
const realisedScripHeaders = [
  "Stock name", "ISIN", "Quantity", "Avg Buy price", "Buy value",
  "Avg Sell price", "Sell value", "Realised P&L", "Realised P&L %",
];
const unrealisedScripHeaders = [
  "Stock name", "ISIN", "Quantity", "Avg Buy price", "Buy value",
  "Closing price", "Closing value", "Unrealised P&L", "Unrealised P&L %",
];

const isinPattern = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const datePattern = /^(\d{2})-(\d{2})-(\d{4})$/;
const maxRows = 20_000;
const maxColumns = 50;

function text(value: Cell): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

function moneyPaise(value: Cell, label: string, rowNumber: number): number {
  const number = typeof value === "number" ? value : Number(text(value).replace(/,/g, ""));
  const paise = Math.round(number * 100);
  if (!Number.isFinite(number) || !Number.isSafeInteger(paise)) {
    throw new GrowwImportError(`${label} is invalid on row ${rowNumber}.`);
  }
  return paise;
}

function quantity(value: Cell, rowNumber: number): number {
  const parsed = typeof value === "number" ? value : Number(text(value).replace(/,/g, ""));
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new GrowwImportError(`Quantity must be a positive whole number on row ${rowNumber}.`);
  }
  return parsed;
}

function isoDate(value: Cell, label: string, rowNumber: number): string {
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) return `${parsed.y.toString().padStart(4, "0")}-${parsed.m.toString().padStart(2, "0")}-${parsed.d.toString().padStart(2, "0")}`;
  }
  if (value instanceof Date && !Number.isNaN(value.valueOf())) {
    return `${value.getUTCFullYear().toString().padStart(4, "0")}-${(value.getUTCMonth() + 1).toString().padStart(2, "0")}-${value.getUTCDate().toString().padStart(2, "0")}`;
  }
  const match = datePattern.exec(text(value));
  if (!match) throw new GrowwImportError(`${label} is invalid on row ${rowNumber}.`);
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== iso) {
    throw new GrowwImportError(`${label} is invalid on row ${rowNumber}.`);
  }
  return iso;
}

function readRows(sheet: XLSX.WorkSheet, sheetName: string): Row[] {
  const range = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]) : null;
  if (!range) throw new GrowwImportError(`${sheetName} is empty.`);
  if (range.e.r - range.s.r + 1 > maxRows || range.e.c - range.s.c + 1 > maxColumns) {
    throw new GrowwImportError(`${sheetName} is larger than the supported Groww report format.`);
  }
  return XLSX.utils.sheet_to_json<Row>(sheet, { header: 1, raw: true, defval: null, blankrows: true });
}

function findHeader(rows: Row[], headers: string[], startAt = 0): number {
  return rows.findIndex((row, index) => index >= startAt && headers.every((header, column) => text(row[column]) === header));
}

function parseTradeSection(rows: Row[], headerIndex: number, endIndex: number, status: "open" | "closed"): GrowwPreviewPosition[] {
  const positions: GrowwPreviewPosition[] = [];
  for (let index = headerIndex + 1; index < endIndex; index += 1) {
    const row = rows[index] ?? [];
    if (row.every((cell) => text(cell) === "")) continue;
    const rowNumber = index + 1;
    const stockName = text(row[0]);
    const isin = text(row[1]).toUpperCase();
    if (!stockName || !isinPattern.test(isin)) {
      throw new GrowwImportError(`Trade Level row ${rowNumber} does not match the expected Groww format.`);
    }
    const remark = text(row[10]);
    positions.push({
      sourceRow: rowNumber,
      status,
      stockName,
      isin,
      instrumentType: "stock",
      underlyingSymbol: null,
      expiryDate: null,
      strikePaise: null,
      optionType: null,
      lotSize: null,
      quantity: quantity(row[2], rowNumber),
      entryDate: isoDate(row[3], "Buy date", rowNumber),
      exitDate: status === "closed" ? isoDate(row[6], "Sell date", rowNumber) : null,
      entryPricePaise: moneyPaise(row[4], "Buy price", rowNumber),
      exitPricePaise: status === "closed" ? moneyPaise(row[7], "Sell price", rowNumber) : null,
      reportedPnlPaise: moneyPaise(row[9], status === "closed" ? "Realised P&L" : "Unrealised P&L", rowNumber),
      remark: remark || null,
      needsDirectionReview: /intraday/i.test(remark),
      inferredDirection: /intraday/i.test(remark) ? null : "long",
    });
  }
  return positions;
}

type ScripSummary = { quantity: number; buyValuePaise: number; closingValuePaise: number; pnlPaise: number };

function parseScripSection(rows: Row[], headerIndex: number, endIndex: number): Map<string, ScripSummary> {
  const result = new Map<string, ScripSummary>();
  for (let index = headerIndex + 1; index < endIndex; index += 1) {
    const row = rows[index] ?? [];
    if (row.every((cell) => text(cell) === "")) continue;
    const rowNumber = index + 1;
    const isin = text(row[1]).toUpperCase();
    if (!isinPattern.test(isin)) throw new GrowwImportError(`Scrip Level row ${rowNumber} does not match the expected Groww format.`);
    if (result.has(isin)) throw new GrowwImportError(`Scrip Level contains the same ISIN more than once in one section on row ${rowNumber}.`);
    result.set(isin, {
      quantity: quantity(row[2], rowNumber),
      buyValuePaise: moneyPaise(row[4], "Buy value", rowNumber),
      closingValuePaise: moneyPaise(row[6], "Sell or closing value", rowNumber),
      pnlPaise: moneyPaise(row[7], "P&L", rowNumber),
    });
  }
  return result;
}

function sectionEnd(rows: Row[], headerIndex: number, marker: string): number {
  const next = rows.findIndex((row, index) => index > headerIndex && text(row[0]) === marker);
  if (next < 0) throw new GrowwImportError(`Groww section marker “${marker}” is missing.`);
  return next;
}

function aggregateStockPositions(positions: GrowwPreviewPosition[], rows: Row[]): Map<string, ScripSummary> {
  const result = new Map<string, ScripSummary>();
  for (const position of positions) {
    const source = rows[position.sourceRow - 1];
    const isin = position.isin!;
    const current = result.get(isin) ?? { quantity: 0, buyValuePaise: 0, closingValuePaise: 0, pnlPaise: 0 };
    current.quantity += position.quantity;
    current.buyValuePaise += moneyPaise(source[5], "Buy value", position.sourceRow);
    current.closingValuePaise += moneyPaise(source[8], "Sell or closing value", position.sourceRow);
    current.pnlPaise += position.reportedPnlPaise;
    result.set(isin, current);
  }
  return result;
}

function summariesMatch(actual: Map<string, ScripSummary>, expected: Map<string, ScripSummary>): boolean {
  if (actual.size !== expected.size) return false;
  for (const [isin, value] of actual) {
    const other = expected.get(isin);
    if (!other || value.quantity !== other.quantity || value.buyValuePaise !== other.buyValuePaise || value.closingValuePaise !== other.closingValuePaise || value.pnlPaise !== other.pnlPaise) return false;
  }
  return true;
}

function summaryValue(rows: Row[], label: string, beforeIndex: number): number {
  const rowIndex = rows.findIndex((row, index) => index < beforeIndex && text(row[0]) === label);
  if (rowIndex < 0) throw new GrowwImportError(`The ${label} summary is missing.`);
  return moneyPaise(rows[rowIndex][1], label, rowIndex + 1);
}

function countIdenticalRows(positions: GrowwPreviewPosition[]): number {
  const counts = new Map<string, number>();
  for (const position of positions) {
    const key = JSON.stringify({ ...position, sourceRow: 0 });
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.values()].reduce((total, count) => total + Math.max(0, count - 1), 0);
}

function reportPeriod(rows: Row[]): { from: string; to: string } {
  const title = rows.flat().map(text).find((value) => /P&L Statement for stocks from/i.test(value)) ?? "";
  const match = /from\s+(\d{2}-\d{2}-\d{4})\s+TO\s+(\d{2}-\d{2}-\d{4})/i.exec(title);
  if (!match) throw new GrowwImportError("The Groww report period could not be identified.");
  return { from: isoDate(match[1], "Report start date", 1), to: isoDate(match[2], "Report end date", 1) };
}

function parseGrowwStockPnlWorkbook(workbook: XLSX.WorkBook, fileName: string): GrowwImportPreview {
  const tradeSheet = workbook.Sheets["Trade Level"];
  const scripSheet = workbook.Sheets["Scrip Level"];
  if (!tradeSheet || !scripSheet) throw new GrowwImportError("This is not the expected Groww Stocks P&L workbook. Trade Level and Scrip Level sheets are required.");

  const tradeRows = readRows(tradeSheet, "Trade Level");
  const scripRows = readRows(scripSheet, "Scrip Level");
  const realisedHeader = findHeader(tradeRows, realisedTradeHeaders);
  const unrealisedHeader = findHeader(tradeRows, unrealisedTradeHeaders, realisedHeader + 1);
  const realisedScripHeader = findHeader(scripRows, realisedScripHeaders);
  const unrealisedScripHeader = findHeader(scripRows, unrealisedScripHeaders, realisedScripHeader + 1);
  if ([realisedHeader, unrealisedHeader, realisedScripHeader, unrealisedScripHeader].some((value) => value < 0)) {
    throw new GrowwImportError("The Groww workbook columns have changed or are incomplete. No positions were imported.");
  }

  const realisedPositions = parseTradeSection(tradeRows, realisedHeader, sectionEnd(tradeRows, realisedHeader, "Unrealised trades"), "closed");
  const unrealisedEnd = tradeRows.findIndex((row, index) => index > unrealisedHeader && /^Disclaimer/i.test(text(row[0])));
  if (unrealisedEnd < 0) throw new GrowwImportError("The end of the unrealised trades section could not be identified.");
  const unrealisedPositions = parseTradeSection(tradeRows, unrealisedHeader, unrealisedEnd, "open");
  const positions = [...realisedPositions, ...unrealisedPositions];

  const realisedScrip = parseScripSection(scripRows, realisedScripHeader, sectionEnd(scripRows, realisedScripHeader, "Total"));
  const unrealisedScrip = parseScripSection(scripRows, unrealisedScripHeader, sectionEnd(scripRows, unrealisedScripHeader, "Total"));
  const tradeToSummary = summariesMatch(aggregateStockPositions(realisedPositions, tradeRows), realisedScrip)
    && summariesMatch(aggregateStockPositions(unrealisedPositions, tradeRows), unrealisedScrip);

  const realisedTotal = summaryValue(tradeRows, "Realised P&L", realisedHeader);
  const unrealisedTotal = summaryValue(tradeRows, "Unrealised P&L", realisedHeader);
  const reportTotals = realisedPositions.reduce((total, position) => total + position.reportedPnlPaise, 0) === realisedTotal
    && unrealisedPositions.reduce((total, position) => total + position.reportedPnlPaise, 0) === unrealisedTotal;
  const totalChargesPaise = summaryValue(tradeRows, "Total", realisedHeader);
  const chargesHeading = tradeRows.findIndex((row, index) => index < realisedHeader && text(row[0]) === "Charges");
  const totalHeading = tradeRows.findIndex((row, index) => index > chargesHeading && index < realisedHeader && text(row[0]) === "Total");
  if (chargesHeading < 0 || totalHeading < 0) throw new GrowwImportError("The Groww charges summary is incomplete.");
  const chargeParts = tradeRows.slice(chargesHeading + 1, totalHeading).reduce((total, row, index) => {
    if (text(row[0]) === "" && text(row[1]) === "") return total;
    return total + moneyPaise(row[1], "Charge", chargesHeading + index + 2);
  }, 0);
  const chargeBreakdown = chargeParts === totalChargesPaise;
  const blockingIssues = [
    !tradeToSummary ? "Trade Level values do not reconcile with Scrip Level." : null,
    !reportTotals ? "Trade-level P&L does not reconcile with the report summary." : null,
    !chargeBreakdown ? "The charge breakdown does not reconcile with the reported total." : null,
  ].filter((issue): issue is string => issue !== null);
  const identicalRowsRetained = countIdenticalRows(positions);
  const needsReview = positions.filter((position) => position.needsDirectionReview).length;
  const warnings = [
    "Groww provides dates without execution times. TradeLens will preserve date-only accuracy.",
    "Charges are reported for the whole file, so per-position charges remain unknown.",
    unrealisedPositions.length ? "Unrealised closing prices are valuation snapshots, not exits." : null,
    needsReview ? `${needsReview} intraday position${needsReview === 1 ? " needs" : "s need"} direction confirmation before database import.` : null,
    identicalRowsRetained ? `${identicalRowsRetained} identical source row${identicalRowsRetained === 1 ? " was" : "s were"} retained because the Scrip Level totals confirm them.` : null,
  ].filter((warning): warning is string => warning !== null);

  return {
    reportType: "stocks",
    summarySheetName: "Scrip Level",
    fileName,
    period: reportPeriod(tradeRows),
    totalPositions: positions.length,
    closedPositions: realisedPositions.length,
    openPositions: unrealisedPositions.length,
    distinctInstruments: new Set(positions.map((position) => position.isin)).size,
    needsReview,
    identicalRowsRetained,
    totalChargesPaise,
    ready: blockingIssues.length === 0,
    reconciliation: { tradeToSummary, reportTotals, chargeBreakdown },
    warnings,
    blockingIssues,
    positions,
  };
}

const fnoTradeHeaders = [
  "Scrip Name", "Quantity", "Buy Date", "Buy Price", "Buy Value",
  "Sell Date", "Sell Price", "Sell Value", "Realized P&L",
];
const fnoContractHeaders = [
  "Scrip Name", "Quantity", "Avg Buy Price", "Buy Value",
  "Avg Sell Price", "Sell Value", "Realized P&L",
];
const namedMonths: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

type OptionContract = {
  key: string;
  underlyingSymbol: string;
  expiryDate: string;
  strikePaise: number;
  optionType: "call" | "put";
};

function namedIsoDate(value: Cell, label: string, rowNumber: number): string {
  const match = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(text(value));
  if (!match) throw new GrowwImportError(`${label} is invalid on row ${rowNumber}.`);
  const month = namedMonths[match[2].toUpperCase()];
  if (!month) throw new GrowwImportError(`${label} is invalid on row ${rowNumber}.`);
  const iso = `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== iso) {
    throw new GrowwImportError(`${label} is invalid on row ${rowNumber}.`);
  }
  return iso;
}

function parseOptionContract(value: Cell, rowNumber: number): OptionContract {
  const name = text(value).replace(/\s+/g, " ");
  const match = /^(.+?)\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{2})\s+(\d+(?:\.\d+)?)\s+(Call|Put)$/i.exec(name);
  if (!match) throw new GrowwImportError(`Option contract name is invalid on row ${rowNumber}.`);
  const underlyingSymbol = match[1].trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9 .&-]{0,39}$/.test(underlyingSymbol)) {
    throw new GrowwImportError(`Option underlying is invalid on row ${rowNumber}.`);
  }
  const month = namedMonths[match[3].toUpperCase()];
  if (!month) throw new GrowwImportError(`Option expiry is invalid on row ${rowNumber}.`);
  const year = 2000 + Number(match[4]);
  const expiryDate = `${year}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  const parsedExpiry = new Date(`${expiryDate}T00:00:00Z`);
  if (Number.isNaN(parsedExpiry.valueOf()) || parsedExpiry.toISOString().slice(0, 10) !== expiryDate) {
    throw new GrowwImportError(`Option expiry is invalid on row ${rowNumber}.`);
  }
  const strikePaise = moneyPaise(match[5], "Option strike", rowNumber);
  if (strikePaise <= 0) throw new GrowwImportError(`Option strike is invalid on row ${rowNumber}.`);
  const optionType = match[6].toLowerCase() as "call" | "put";
  return {
    key: [underlyingSymbol, expiryDate, strikePaise, optionType].join("|"),
    underlyingSymbol,
    expiryDate,
    strikePaise,
    optionType,
  };
}

function fnoReportPeriod(rows: Row[]): { from: string; to: string } {
  const title = rows.flat().map(text).find((value) => /P&L Statement for Futures & Options from/i.test(value)) ?? "";
  const match = /from\s+(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})\s+to\s+(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/i.exec(title);
  if (!match) throw new GrowwImportError("The Groww F&O report period could not be identified.");
  return { from: namedIsoDate(match[1], "Report start date", 1), to: namedIsoDate(match[2], "Report end date", 1) };
}

function findMarker(rows: Row[], marker: string, startAt = 0): number {
  return rows.findIndex((row, index) => index >= startAt && text(row[0]) === marker);
}

function parseFnoTradeRows(rows: Row[], headerIndex: number, endIndex: number): GrowwPreviewPosition[] {
  const positions: GrowwPreviewPosition[] = [];
  for (let index = headerIndex + 1; index < endIndex; index += 1) {
    const row = rows[index] ?? [];
    if (row.every((cell) => text(cell) === "")) continue;
    const rowNumber = index + 1;
    const stockName = text(row[0]).replace(/\s+/g, " ");
    const contract = parseOptionContract(stockName, rowNumber);
    const buyDate = namedIsoDate(row[2], "Buy date", rowNumber);
    const sellDate = namedIsoDate(row[5], "Sell date", rowNumber);
    const inferredDirection = buyDate === sellDate ? null : buyDate < sellDate ? "long" : "short";
    positions.push({
      sourceRow: rowNumber,
      status: "closed",
      stockName,
      instrumentType: "option",
      isin: null,
      underlyingSymbol: contract.underlyingSymbol,
      expiryDate: contract.expiryDate,
      strikePaise: contract.strikePaise,
      optionType: contract.optionType,
      lotSize: null,
      quantity: quantity(row[1], rowNumber),
      entryDate: buyDate,
      exitDate: sellDate,
      entryPricePaise: moneyPaise(row[3], "Buy price", rowNumber),
      exitPricePaise: moneyPaise(row[6], "Sell price", rowNumber),
      reportedPnlPaise: moneyPaise(row[8], "Realised P&L", rowNumber),
      remark: buyDate === sellDate ? "Same-day trade" : null,
      needsDirectionReview: buyDate === sellDate,
      inferredDirection,
    });
  }
  return positions;
}

function parseContractSummary(rows: Row[], headerIndex: number, endIndex: number): Map<string, ScripSummary> {
  const result = new Map<string, ScripSummary>();
  for (let index = headerIndex + 1; index < endIndex; index += 1) {
    const row = rows[index] ?? [];
    if (row.every((cell) => text(cell) === "")) continue;
    const rowNumber = index + 1;
    const contract = parseOptionContract(row[0], rowNumber);
    if (result.has(contract.key)) throw new GrowwImportError(`Contract Level contains the same option contract more than once on row ${rowNumber}.`);
    result.set(contract.key, {
      quantity: quantity(row[1], rowNumber),
      buyValuePaise: moneyPaise(row[3], "Buy value", rowNumber),
      closingValuePaise: moneyPaise(row[5], "Sell value", rowNumber),
      pnlPaise: moneyPaise(row[6], "Realised P&L", rowNumber),
    });
  }
  return result;
}

function aggregateFnoPositions(positions: GrowwPreviewPosition[], rows: Row[]): Map<string, ScripSummary> {
  const result = new Map<string, ScripSummary>();
  for (const position of positions) {
    const contract = parseOptionContract(position.stockName, position.sourceRow);
    const source = rows[position.sourceRow - 1];
    const current = result.get(contract.key) ?? { quantity: 0, buyValuePaise: 0, closingValuePaise: 0, pnlPaise: 0 };
    current.quantity += position.quantity;
    current.buyValuePaise += moneyPaise(source[4], "Buy value", position.sourceRow);
    current.closingValuePaise += moneyPaise(source[7], "Sell value", position.sourceRow);
    current.pnlPaise += position.reportedPnlPaise;
    result.set(contract.key, current);
  }
  return result;
}

function parseGrowwFnoPnlWorkbook(workbook: XLSX.WorkBook, fileName: string): GrowwImportPreview {
  const tradeSheet = workbook.Sheets["Trade Level"];
  const contractSheet = workbook.Sheets["Contract Level"];
  if (!tradeSheet || !contractSheet) {
    throw new GrowwImportError("This is not the expected Groww F&O P&L workbook. Trade Level and Contract Level sheets are required.");
  }
  const tradeRows = readRows(tradeSheet, "Trade Level");
  const contractRows = readRows(contractSheet, "Contract Level");
  const tradeHeading = findMarker(tradeRows, "Realised trades (trade level)");
  const tradeFuturesMarker = findMarker(tradeRows, "Futures", tradeHeading + 1);
  const tradeFuturesHeader = findHeader(tradeRows, fnoTradeHeaders, tradeFuturesMarker + 1);
  const tradeOptionsMarker = findMarker(tradeRows, "Options", tradeFuturesHeader + 1);
  const tradeOptionsHeader = findHeader(tradeRows, fnoTradeHeaders, tradeOptionsMarker + 1);
  const tradeEnd = tradeRows.findIndex((row, index) => index > tradeOptionsHeader && /^Disclaimer/i.test(text(row[0])));
  const contractFuturesMarker = findMarker(contractRows, "Futures");
  const contractFuturesHeader = findHeader(contractRows, fnoContractHeaders, contractFuturesMarker + 1);
  const contractFuturesTotal = findMarker(contractRows, "Total", contractFuturesHeader + 1);
  const contractOptionsMarker = findMarker(contractRows, "Options", contractFuturesTotal + 1);
  const contractOptionsHeader = findHeader(contractRows, fnoContractHeaders, contractOptionsMarker + 1);
  const contractOptionsTotal = findMarker(contractRows, "Total", contractOptionsHeader + 1);
  if ([tradeHeading, tradeFuturesMarker, tradeFuturesHeader, tradeOptionsMarker, tradeOptionsHeader, tradeEnd,
    contractFuturesMarker, contractFuturesHeader, contractFuturesTotal, contractOptionsMarker, contractOptionsHeader, contractOptionsTotal]
    .some((value) => value < 0)) {
    throw new GrowwImportError("The Groww F&O workbook columns or section markers have changed. No positions were imported.");
  }

  const futuresTradeRows = tradeRows.slice(tradeFuturesHeader + 1, tradeOptionsMarker).filter((row) => row.some((cell) => text(cell) !== ""));
  const futuresContractRows = contractRows.slice(contractFuturesHeader + 1, contractFuturesTotal).filter((row) => row.some((cell) => text(cell) !== ""));
  const futuresContractTotal = moneyPaise(contractRows[contractFuturesTotal][6], "Futures contract total", contractFuturesTotal + 1);
  if (futuresTradeRows.length || futuresContractRows.length || futuresContractTotal !== 0) {
    throw new GrowwImportError("This report contains futures trades. The current checkpoint supports realised options only, so nothing was imported.");
  }

  const positions = parseFnoTradeRows(tradeRows, tradeOptionsHeader, tradeEnd);
  if (!positions.length) throw new GrowwImportError("The Groww F&O report contains no realised option trades.");
  const contractSummary = parseContractSummary(contractRows, contractOptionsHeader, contractOptionsTotal);
  const tradeToSummary = summariesMatch(aggregateFnoPositions(positions, tradeRows), contractSummary);

  const chargesHeading = findMarker(tradeRows, "Charges");
  const realisedHeading = findMarker(tradeRows, "Realised P&L");
  const optionsSummary = findMarker(tradeRows, "Options", realisedHeading + 1);
  const summaryTotal = findMarker(tradeRows, "Total", optionsSummary + 1);
  const chargeTotal = findMarker(tradeRows, "Total", chargesHeading + 1);
  const futuresSummary = findMarker(tradeRows, "Futures", realisedHeading + 1);
  if ([chargesHeading, realisedHeading, futuresSummary, optionsSummary, summaryTotal, chargeTotal].some((value) => value < 0) || chargeTotal >= tradeHeading) {
    throw new GrowwImportError("The Groww F&O summary or charges section is incomplete.");
  }
  const futuresPnlPaise = moneyPaise(tradeRows[futuresSummary][1], "Futures P&L", futuresSummary + 1);
  const optionsPnlPaise = moneyPaise(tradeRows[optionsSummary][1], "Options P&L", optionsSummary + 1);
  const totalPnlPaise = moneyPaise(tradeRows[summaryTotal][1], "Total P&L", summaryTotal + 1);
  const tradePnlPaise = positions.reduce((total, position) => total + position.reportedPnlPaise, 0);
  const reportTotals = futuresPnlPaise === 0 && tradePnlPaise === optionsPnlPaise && totalPnlPaise === optionsPnlPaise;
  const totalChargesPaise = moneyPaise(tradeRows[chargeTotal][1], "Total charges", chargeTotal + 1);
  const chargeParts = tradeRows.slice(chargesHeading + 1, chargeTotal).reduce((total, row, index) => {
    if (text(row[0]) === "" && text(row[1]) === "") return total;
    return total + moneyPaise(row[1], "Charge", chargesHeading + index + 2);
  }, 0);
  const chargeBreakdown = chargeParts === totalChargesPaise;
  const blockingIssues = [
    !tradeToSummary ? "Trade Level values do not reconcile with Contract Level." : null,
    !reportTotals ? "Trade-level option P&L does not reconcile with the report summary." : null,
    !chargeBreakdown ? "The charge breakdown does not reconcile with the reported total." : null,
  ].filter((issue): issue is string => issue !== null);
  const identicalRowsRetained = countIdenticalRows(positions);
  const needsReview = positions.filter((position) => position.needsDirectionReview).length;
  const warnings = [
    "Groww provides dates without execution times. TradeLens will preserve date-only accuracy.",
    "The report does not provide option lot size. Quantity is retained as broker-reported units.",
    "Charges are reported for the whole file, so per-position charges remain unknown.",
    needsReview ? `${needsReview} same-day option lot${needsReview === 1 ? " needs" : "s need"} direction confirmation before database import.` : null,
    identicalRowsRetained ? `${identicalRowsRetained} identical source lot${identicalRowsRetained === 1 ? " was" : "s were"} retained because Contract Level totals confirm them.` : null,
  ].filter((warning): warning is string => warning !== null);

  return {
    reportType: "fno",
    summarySheetName: "Contract Level",
    fileName,
    period: fnoReportPeriod(tradeRows),
    totalPositions: positions.length,
    closedPositions: positions.length,
    openPositions: 0,
    distinctInstruments: contractSummary.size,
    needsReview,
    identicalRowsRetained,
    totalChargesPaise,
    ready: blockingIssues.length === 0,
    reconciliation: { tradeToSummary, reportTotals, chargeBreakdown },
    warnings,
    blockingIssues,
    positions,
  };
}

export function parseGrowwPnlWorkbook(data: Uint8Array, fileName: string): GrowwImportPreview {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(data, {
      type: "array",
      cellDates: false,
      sheets: ["Trade Level", "Scrip Level", "Contract Level"],
      sheetRows: maxRows,
    });
  } catch {
    throw new GrowwImportError("TradeLens could not read this Excel workbook. Download a fresh Groww P&L report and try again.");
  }
  const hasStockSummary = Boolean(workbook.Sheets["Scrip Level"]);
  const hasFnoSummary = Boolean(workbook.Sheets["Contract Level"]);
  if (hasStockSummary && hasFnoSummary) {
    throw new GrowwImportError("This workbook contains both stock and F&O summary sheets and cannot be identified safely.");
  }
  if (hasStockSummary) return parseGrowwStockPnlWorkbook(workbook, fileName);
  if (hasFnoSummary) return parseGrowwFnoPnlWorkbook(workbook, fileName);
  throw new GrowwImportError("This is not a supported Groww P&L workbook. A Scrip Level or Contract Level sheet is required.");
}
