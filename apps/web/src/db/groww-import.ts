import { createHash, randomUUID } from "node:crypto";
import type { Client, Transaction } from "@libsql/client";
import { parseGrowwPnlWorkbook, type GrowwImportPreview, type GrowwPreviewPosition } from "../domain/imports/groww-pnl";
import { DEMO_USER_ID } from "./positions";

export type GrowwDirection = "long" | "short";
export type GrowwDirectionChoices = Record<string, GrowwDirection>;

export type GrowwImportSummary = {
  total: number;
  imported: number;
  updated: number;
  skipped: number;
  alreadyImported: boolean;
  importId: string;
};

export type GrowwImportRowPlan = {
  sourceRow: number;
  outcome: "new" | "update" | "skip" | "conflict";
  note: string;
};

export type GrowwImportPlan = {
  alreadyImported: boolean;
  added: number;
  updated: number;
  skipped: number;
  conflicts: number;
  rows: GrowwImportRowPlan[];
};

export type GrowwImportInspection = {
  preview: GrowwImportPreview;
  plan: GrowwImportPlan;
};

export type GrowwImportHistoryRecord = {
  id: string;
  reportType: "stocks" | "fno";
  fileName: string;
  reportFrom: string;
  reportTo: string;
  sourceRows: number;
  importedPositions: number;
  updatedPositions: number;
  skippedPositions: number;
  totalChargesPaise: number;
  importedAtUtc: string;
};

type Executor = Pick<Client, "execute"> | Pick<Transaction, "execute">;

function sha256(value: string | Uint8Array | ArrayBuffer): string {
  return createHash("sha256").update(typeof value === "string" ? value : new Uint8Array(value)).digest("hex");
}

function instrumentIdentity(position: GrowwPreviewPosition): string {
  if (position.instrumentType === "stock") return position.isin!;
  return ["option", position.underlyingSymbol, position.expiryDate, position.strikePaise, position.optionType].join("|");
}

function rowIdentity(position: GrowwPreviewPosition): string {
  return [position.status, instrumentIdentity(position), position.quantity, position.entryDate, position.entryPricePaise,
    position.exitDate ?? "", position.exitPricePaise ?? "", position.reportedPnlPaise].join("|");
}

function entryIdentity(position: GrowwPreviewPosition): string {
  return sha256([instrumentIdentity(position), position.quantity, position.entryDate, position.entryPricePaise].join("|")).slice(0, 40);
}

function identitiesFor(position: GrowwPreviewPosition, occurrences: Map<string, number>) {
  const baseIdentity = rowIdentity(position);
  const occurrence = (occurrences.get(baseIdentity) ?? 0) + 1;
  occurrences.set(baseIdentity, occurrence);
  return {
    rowKey: sha256(`groww-row-v1|${baseIdentity}|${occurrence}`).slice(0, 48),
    entryKey: entryIdentity(position),
  };
}

export async function inspectGrowwWorkbook(client: Client, data: Uint8Array, fileName: string, userId = DEMO_USER_ID): Promise<GrowwImportInspection> {
  const preview = parseGrowwPnlWorkbook(data, fileName);
  const accountId = await actualAccountId(client, userId);
  const fileHash = sha256(data);
  const existingImport = await client.execute({
    sql: "SELECT id FROM broker_imports WHERE account_id = ? AND broker = 'groww' AND file_hash = ? LIMIT 1",
    args: [accountId, fileHash],
  });
  if (existingImport.rows.length) {
    return {
      preview,
      plan: {
        alreadyImported: true,
        added: 0,
        updated: 0,
        skipped: preview.totalPositions,
        conflicts: 0,
        rows: preview.positions.map((position) => ({ sourceRow: position.sourceRow, outcome: "skip", note: "Already imported from this file" })),
      },
    };
  }

  const occurrences = new Map<string, number>();
  const rows: GrowwImportRowPlan[] = [];
  for (const position of preview.positions) {
    const { rowKey, entryKey } = identitiesFor(position, occurrences);
    const seen = await client.execute({
      sql: "SELECT position_id FROM broker_import_rows WHERE account_id = ? AND broker = 'groww' AND row_key = ? LIMIT 1",
      args: [accountId, rowKey],
    });
    if (seen.rows.length) {
      rows.push({ sourceRow: position.sourceRow, outcome: "skip", note: "Exact trade lot already imported" });
      continue;
    }
    if (position.status === "closed") {
      const candidates = await client.execute({
        sql: `SELECT DISTINCT p.id
          FROM broker_import_rows bir
          JOIN positions p ON p.id = bir.position_id
          WHERE bir.account_id = ? AND bir.broker = 'groww' AND bir.entry_key = ? AND p.status = 'open'`,
        args: [accountId, entryKey],
      });
      if (candidates.rows.length > 1) {
        rows.push({ sourceRow: position.sourceRow, outcome: "conflict", note: "More than one open position matches this entry" });
        continue;
      }
      if (candidates.rows.length === 1) {
        rows.push({ sourceRow: position.sourceRow, outcome: "update", note: "Will close the matching imported open position" });
        continue;
      }
    }
    rows.push({ sourceRow: position.sourceRow, outcome: "new", note: "Will create a new position" });
  }

  return {
    preview,
    plan: {
      alreadyImported: false,
      added: rows.filter((row) => row.outcome === "new").length,
      updated: rows.filter((row) => row.outcome === "update").length,
      skipped: rows.filter((row) => row.outcome === "skip").length,
      conflicts: rows.filter((row) => row.outcome === "conflict").length,
      rows,
    },
  };
}

export async function listGrowwImportHistory(client: Client, userId = DEMO_USER_ID): Promise<GrowwImportHistoryRecord[]> {
  const accountId = await actualAccountId(client, userId);
  const result = await client.execute({
    sql: `SELECT bi.id, bi.file_name, bi.report_from, bi.report_to, bi.source_rows, bi.imported_positions,
      bi.updated_positions, bi.skipped_positions, bi.total_charges_paise, bi.imported_at_utc,
      CASE WHEN EXISTS (
        SELECT 1 FROM broker_import_rows bir
        JOIN positions p ON p.id = bir.position_id
        JOIN instruments i ON i.id = p.instrument_id
        WHERE bir.import_id = bi.id AND i.instrument_type = 'option'
      ) THEN 'fno' ELSE 'stocks' END AS report_type
      FROM broker_imports bi
      WHERE bi.account_id = ? AND bi.broker = 'groww'
      ORDER BY bi.imported_at_utc DESC, bi.id DESC`,
    args: [accountId],
  });
  return result.rows.map((row) => ({
    id: String(row.id),
    reportType: String(row.report_type) as "stocks" | "fno",
    fileName: String(row.file_name),
    reportFrom: String(row.report_from),
    reportTo: String(row.report_to),
    sourceRows: Number(row.source_rows),
    importedPositions: Number(row.imported_positions),
    updatedPositions: Number(row.updated_positions),
    skippedPositions: Number(row.skipped_positions),
    totalChargesPaise: Number(row.total_charges_paise),
    importedAtUtc: String(row.imported_at_utc),
  }));
}

function datedInstant(date: string): string {
  // Noon in India is used only as a stable storage instant. The precision column
  // ensures the UI presents this as a date and never as an execution time.
  return `${date}T06:30:00.000Z`;
}

function safeSymbol(name: string, isin: string): string {
  const normalized = name.toUpperCase().replace(/[^A-Z0-9.&-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 25);
  return normalized || isin;
}

function safeOptionSymbol(position: GrowwPreviewPosition): string {
  const strike = ((position.strikePaise ?? 0) / 100).toFixed(2).replace(/\.00$/, "");
  return `${position.underlyingSymbol}-${position.expiryDate}-${strike}-${position.optionType === "put" ? "PE" : "CE"}`;
}

async function actualAccountId(executor: Executor, userId: string): Promise<string> {
  const result = await executor.execute({
    sql: "SELECT id FROM accounts WHERE user_id = ? AND kind = 'actual' LIMIT 1",
    args: [userId],
  });
  if (!result.rows[0]?.id) throw new Error("The Actual account is not available.");
  return String(result.rows[0].id);
}

async function ensureGrowwInstrument(executor: Executor, position: GrowwPreviewPosition, createdAtUtc: string): Promise<string> {
  if (position.instrumentType === "stock") {
    const existing = await executor.execute({ sql: "SELECT id FROM instruments WHERE isin = ? LIMIT 1", args: [position.isin] });
    if (existing.rows[0]?.id) {
      const id = String(existing.rows[0].id);
      await executor.execute({ sql: "UPDATE instruments SET display_name = ? WHERE id = ?", args: [position.stockName, id] });
      return id;
    }
    const id = `instrument-groww-${sha256(position.isin!).slice(0, 24)}`;
    await executor.execute({
      sql: `INSERT INTO instruments
        (id, instrument_type, exchange, symbol, isin, display_name, underlying_symbol, expiry_date, strike_paise, option_type, lot_size, created_at_utc)
        VALUES (?, 'stock', 'UNSPECIFIED', ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?)`,
      args: [id, safeSymbol(position.stockName, position.isin!), position.isin, position.stockName, createdAtUtc],
    });
    return id;
  }

  const existing = await executor.execute({
    sql: `SELECT id FROM instruments
      WHERE instrument_type = 'option' AND underlying_symbol = ? AND expiry_date = ?
        AND strike_paise = ? AND option_type = ?
      ORDER BY created_at_utc, id LIMIT 1`,
    args: [position.underlyingSymbol, position.expiryDate, position.strikePaise, position.optionType],
  });
  if (existing.rows[0]?.id) {
    const id = String(existing.rows[0].id);
    await executor.execute({ sql: "UPDATE instruments SET display_name = ? WHERE id = ?", args: [position.stockName, id] });
    return id;
  }
  const id = `instrument-groww-option-${sha256(instrumentIdentity(position)).slice(0, 20)}`;
  await executor.execute({
    sql: `INSERT INTO instruments
      (id, instrument_type, exchange, symbol, isin, display_name, underlying_symbol, expiry_date, strike_paise, option_type, lot_size, created_at_utc)
      VALUES (?, 'option', 'UNSPECIFIED', ?, NULL, ?, ?, ?, ?, ?, NULL, ?)`,
    args: [id, safeOptionSymbol(position), position.stockName, position.underlyingSymbol, position.expiryDate, position.strikePaise, position.optionType, createdAtUtc],
  });
  return id;
}

function directionsFor(preview: GrowwImportPreview, choices: GrowwDirectionChoices): Map<number, GrowwDirection> {
  const directions = new Map<number, GrowwDirection>();
  for (const position of preview.positions) {
    const choice = choices[String(position.sourceRow)];
    if (position.needsDirectionReview && choice !== "long" && choice !== "short") {
      throw new Error(`Choose Long or Short for ${position.stockName} on source row ${position.sourceRow}.`);
    }
    const inferred = position.inferredDirection;
    if (!position.needsDirectionReview && inferred !== "long" && inferred !== "short") {
      throw new Error(`TradeLens could not determine the direction for ${position.stockName}.`);
    }
    directions.set(position.sourceRow, position.needsDirectionReview ? choice : inferred!);
  }
  return directions;
}

function executionsFor(position: GrowwPreviewPosition, direction: GrowwDirection) {
  if (direction === "long" || position.status === "open") {
    return {
      entryDate: position.entryDate,
      entryPricePaise: position.entryPricePaise,
      exitDate: position.exitDate,
      exitPricePaise: position.exitPricePaise,
    };
  }
  return {
    entryDate: position.exitDate!,
    entryPricePaise: position.exitPricePaise!,
    exitDate: position.entryDate,
    exitPricePaise: position.entryPricePaise,
  };
}

export async function importGrowwWorkbook(client: Client, data: Uint8Array, fileName: string, choices: GrowwDirectionChoices, userId = DEMO_USER_ID): Promise<GrowwImportSummary> {
  const preview = parseGrowwPnlWorkbook(data, fileName);
  if (!preview.ready) throw new Error("This workbook did not pass every reconciliation check.");
  const fileHash = sha256(data);
  const existingAccountId = await actualAccountId(client, userId);
  const existingImport = await client.execute({
    sql: "SELECT id, source_rows FROM broker_imports WHERE account_id = ? AND broker = 'groww' AND file_hash = ? LIMIT 1",
    args: [existingAccountId, fileHash],
  });
  if (existingImport.rows[0]) {
    return { total: preview.totalPositions, imported: 0, updated: 0, skipped: preview.totalPositions, alreadyImported: true, importId: String(existingImport.rows[0].id) };
  }
  const directions = directionsFor(preview, choices);

  const importId = randomUUID();
  const createdAtUtc = new Date().toISOString();
  const occurrences = new Map<string, number>();
  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const transaction = await client.transaction("write");
  try {
    const accountId = await actualAccountId(transaction, userId);
    await transaction.execute({
      sql: `INSERT INTO broker_imports
        (id, account_id, broker, file_hash, file_name, report_from, report_to, source_rows, imported_positions, updated_positions, skipped_positions, total_charges_paise, imported_at_utc)
        VALUES (?, ?, 'groww', ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
      args: [importId, accountId, fileHash, fileName, preview.period.from, preview.period.to, preview.totalPositions, preview.totalChargesPaise, createdAtUtc],
    });

    for (const position of preview.positions) {
      const { rowKey, entryKey } = identitiesFor(position, occurrences);
      const seen = await transaction.execute({
        sql: "SELECT position_id FROM broker_import_rows WHERE account_id = ? AND broker = 'groww' AND row_key = ? LIMIT 1",
        args: [accountId, rowKey],
      });
      if (seen.rows.length) {
        skipped += 1;
        continue;
      }

      const direction = directions.get(position.sourceRow)!;
      const execution = executionsFor(position, direction);
      const instrumentId = await ensureGrowwInstrument(transaction, position, createdAtUtc);
      let positionId: string | null = null;
      let outcome: "created" | "closed_existing" = "created";

      if (position.status === "closed") {
        const candidates = await transaction.execute({
          sql: `SELECT DISTINCT p.id
            FROM broker_import_rows bir
            JOIN positions p ON p.id = bir.position_id
            WHERE bir.account_id = ? AND bir.broker = 'groww' AND bir.entry_key = ? AND p.status = 'open'`,
          args: [accountId, entryKey],
        });
        if (candidates.rows.length > 1) {
          throw new Error(`More than one imported open position matches ${position.stockName}. Review those positions before importing this report.`);
        }
        if (candidates.rows.length === 1) {
          positionId = String(candidates.rows[0].id);
          const entryLink = await transaction.execute({
            sql: "SELECT fill_id FROM position_fills WHERE position_id = ? AND role = 'entry' AND sequence = 0",
            args: [positionId],
          });
          const entryFillId = String(entryLink.rows[0]?.fill_id ?? "");
          if (!entryFillId) throw new Error(`The imported entry for ${position.stockName} is incomplete.`);
          await transaction.execute({
            sql: "UPDATE fills SET instrument_id = ?, side = ?, price_paise = ?, executed_at_utc = ? WHERE id = ?",
            args: [instrumentId, direction === "long" ? "buy" : "sell", execution.entryPricePaise, datedInstant(execution.entryDate), entryFillId],
          });
          const exitFillId = randomUUID();
          await transaction.execute({
            sql: `INSERT INTO fills
              (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, executed_at_precision, source_timezone, source, source_identifier, created_at_utc)
              VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'date', 'Asia/Kolkata', 'groww', ?, ?)`,
            args: [exitFillId, accountId, instrumentId, direction === "long" ? "sell" : "buy", position.quantity, execution.exitPricePaise!, datedInstant(execution.exitDate!), `groww:${rowKey}:exit`, createdAtUtc],
          });
          await transaction.execute({ sql: "INSERT INTO position_fills (position_id, fill_id, role, sequence) VALUES (?, ?, 'exit', 0)", args: [positionId, exitFillId] });
          await transaction.execute({
            sql: "UPDATE positions SET instrument_id = ?, direction = ?, status = 'closed', reported_pnl_paise = ?, updated_at_utc = ? WHERE id = ?",
            args: [instrumentId, direction, position.reportedPnlPaise, createdAtUtc, positionId],
          });
          outcome = "closed_existing";
          updated += 1;
        }
      }

      if (!positionId) {
        positionId = randomUUID();
        const entryFillId = randomUUID();
        await transaction.execute({
          sql: `INSERT INTO positions
            (id, account_id, instrument_id, direction, status, entry_reason, reflection, review_status, discipline_status, reported_pnl_paise, created_at_utc, updated_at_utc)
            VALUES (?, ?, ?, ?, ?, '', '', 'not_requested', 'unassessed', ?, ?, ?)`,
          args: [positionId, accountId, instrumentId, direction, position.status, position.reportedPnlPaise, createdAtUtc, createdAtUtc],
        });
        await transaction.execute({
          sql: `INSERT INTO fills
            (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, executed_at_precision, source_timezone, source, source_identifier, created_at_utc)
            VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'date', 'Asia/Kolkata', 'groww', ?, ?)`,
          args: [entryFillId, accountId, instrumentId, direction === "long" ? "buy" : "sell", position.quantity, execution.entryPricePaise, datedInstant(execution.entryDate), `groww:${rowKey}:entry`, createdAtUtc],
        });
        await transaction.execute({ sql: "INSERT INTO position_fills (position_id, fill_id, role, sequence) VALUES (?, ?, 'entry', 0)", args: [positionId, entryFillId] });
        if (position.status === "closed") {
          const exitFillId = randomUUID();
          await transaction.execute({
            sql: `INSERT INTO fills
              (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, executed_at_precision, source_timezone, source, source_identifier, created_at_utc)
              VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'date', 'Asia/Kolkata', 'groww', ?, ?)`,
            args: [exitFillId, accountId, instrumentId, direction === "long" ? "sell" : "buy", position.quantity, execution.exitPricePaise!, datedInstant(execution.exitDate!), `groww:${rowKey}:exit`, createdAtUtc],
          });
          await transaction.execute({ sql: "INSERT INTO position_fills (position_id, fill_id, role, sequence) VALUES (?, ?, 'exit', 0)", args: [positionId, exitFillId] });
        }
        imported += 1;
      }

      await transaction.execute({
        sql: `INSERT INTO broker_import_rows
          (id, import_id, account_id, broker, row_key, entry_key, source_row, position_id, outcome, created_at_utc)
          VALUES (?, ?, ?, 'groww', ?, ?, ?, ?, ?, ?)`,
        args: [randomUUID(), importId, accountId, rowKey, entryKey, position.sourceRow, positionId, outcome, createdAtUtc],
      });
    }

    await transaction.execute({
      sql: "UPDATE broker_imports SET imported_positions = ?, updated_positions = ?, skipped_positions = ? WHERE id = ?",
      args: [imported, updated, skipped, importId],
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
  return { total: preview.totalPositions, imported, updated, skipped, alreadyImported: false, importId };
}
