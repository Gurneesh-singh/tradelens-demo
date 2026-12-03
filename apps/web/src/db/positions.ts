import { createHash, randomUUID } from "node:crypto";
import type { Client, Transaction } from "@libsql/client";
import {
  type AccountKind,
  type PositionInput,
  type PositionRecord,
  type PositionReviewStatus,
  type ValidatedPosition,
  validatePosition,
} from "../domain/trades/position";
import { calculateRealisedPnl } from "../domain/trades/realised-pnl";

export const DEMO_USER_ID = "demo-user-aarav";
const ACTUAL_ACCOUNT_ID = "demo-account-actual";
const SIMULATION_ACCOUNT_ID = "demo-account-simulation";

type Executor = Pick<Client, "execute"> | Pick<Transaction, "execute">;
type Discipline = PositionRecord["discipline"];
type PersistOptions = {
  positionId?: string;
  entryFillId?: string;
  exitFillId?: string;
  source?: "manual" | "seed";
  discipline?: Discipline;
  createdAtUtc?: string;
};

function stableInstrumentId(position: ValidatedPosition): string {
  const identity = [position.instrument, position.symbol, position.underlying, position.expiry, position.strikePaise, position.optionType, position.lotSize].join("|");
  return `instrument-${createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
}

function evidenceLabel(reason: string, reflection: string): PositionRecord["evidence"] {
  if (reason && reflection) return "Plan and reflection";
  if (reason || reflection) return "Partial";
  return "Missing";
}

function disciplineLabel(value: string): Discipline {
  if (value === "followed") return "Followed";
  if (value === "review") return "Review";
  return "Unassessed";
}

function disciplineValue(value: Discipline): "followed" | "review" | "unassessed" {
  return value.toLowerCase() as "followed" | "review" | "unassessed";
}

function reviewStatusFor(status: PositionRecord["status"], reason: string, reflection: string): PositionReviewStatus {
  return reason.trim() && (status === "open" || reflection.trim()) ? "complete" : "pending";
}

async function findAccountId(executor: Executor, kind: AccountKind, userId: string): Promise<string> {
  const result = await executor.execute({
    sql: "SELECT id FROM accounts WHERE user_id = ? AND kind = ? LIMIT 1",
    args: [userId, kind],
  });
  const accountId = result.rows[0]?.id;
  if (!accountId) throw new Error(`The ${kind} demo account is not available.`);
  return String(accountId);
}

async function ensureInstrument(executor: Executor, position: ValidatedPosition, createdAtUtc: string): Promise<string> {
  const id = stableInstrumentId(position);
  await executor.execute({
    sql: `INSERT OR IGNORE INTO instruments
      (id, instrument_type, exchange, symbol, underlying_symbol, expiry_date, strike_paise, option_type, lot_size, created_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, position.instrument, position.instrument === "stock" ? "NSE" : "NFO", position.symbol, position.underlying, position.expiry, position.strikePaise, position.optionType, position.lotSize, createdAtUtc],
  });
  return id;
}

const positionSelect = `SELECT
    p.id, a.kind AS account_kind, p.status, i.instrument_type, i.symbol, i.display_name, i.isin, i.exchange, i.underlying_symbol,
    i.expiry_date, i.strike_paise, i.lot_size, i.option_type, p.direction,
    ef.quantity, ef.price_paise AS entry_price_paise, xf.price_paise AS exit_price_paise,
    ef.charges_paise AS entry_charges_paise, xf.charges_paise AS exit_charges_paise,
    ef.executed_at_utc AS opened_at_utc, xf.executed_at_utc AS closed_at_utc,
    ef.executed_at_precision AS entry_time_precision, xf.executed_at_precision AS exit_time_precision,
    ef.source,
    (SELECT bi.file_name FROM broker_import_rows bir JOIN broker_imports bi ON bi.id = bir.import_id WHERE bir.position_id = p.id ORDER BY bir.created_at_utc DESC LIMIT 1) AS source_file_name,
    (SELECT bir.source_row FROM broker_import_rows bir WHERE bir.position_id = p.id ORDER BY bir.created_at_utc DESC LIMIT 1) AS source_row,
    (SELECT bi.report_from FROM broker_import_rows bir JOIN broker_imports bi ON bi.id = bir.import_id WHERE bir.position_id = p.id ORDER BY bir.created_at_utc DESC LIMIT 1) AS source_report_from,
    (SELECT bi.report_to FROM broker_import_rows bir JOIN broker_imports bi ON bi.id = bir.import_id WHERE bir.position_id = p.id ORDER BY bir.created_at_utc DESC LIMIT 1) AS source_report_to,
    (SELECT bi.imported_at_utc FROM broker_import_rows bir JOIN broker_imports bi ON bi.id = bir.import_id WHERE bir.position_id = p.id ORDER BY bir.created_at_utc DESC LIMIT 1) AS imported_at_utc,
    p.reported_pnl_paise, p.entry_reason, p.reflection, p.review_status, p.discipline_status, p.created_at_utc, p.updated_at_utc
  FROM positions p
  JOIN accounts a ON a.id = p.account_id
  JOIN instruments i ON i.id = p.instrument_id
  JOIN position_fills epf ON epf.position_id = p.id AND epf.role = 'entry' AND epf.sequence = 0
  JOIN fills ef ON ef.id = epf.fill_id
  LEFT JOIN position_fills xpf ON xpf.position_id = p.id AND xpf.role = 'exit' AND xpf.sequence = 0
  LEFT JOIN fills xf ON xf.id = xpf.fill_id`;

function rowToRecord(row: Record<string, unknown>): PositionRecord {
  const status = String(row.status) as PositionRecord["status"];
  const direction = String(row.direction) as PositionRecord["direction"];
  const quantity = Number(row.quantity);
  const entryPricePaise = Number(row.entry_price_paise);
  const exitPricePaise = row.exit_price_paise === null ? null : Number(row.exit_price_paise);
  const entryCharges = row.entry_charges_paise === null ? null : Number(row.entry_charges_paise);
  const exitCharges = row.exit_charges_paise === null ? null : Number(row.exit_charges_paise);
  const chargesPaise = entryCharges === null || (status === "closed" && exitCharges === null) ? null : entryCharges + (exitCharges ?? 0);
  const pnl = exitPricePaise === null ? null : calculateRealisedPnl({ direction, quantity, entryPricePaise, exitPricePaise, allocatedChargesPaise: chargesPaise ?? undefined });
  const reason = String(row.entry_reason);
  const reflection = String(row.reflection);
  return {
    id: String(row.id), account: String(row.account_kind) as AccountKind, status,
    instrument: String(row.instrument_type) as PositionRecord["instrument"], symbol: String(row.symbol),
    displayName: row.display_name === null ? null : String(row.display_name),
    isin: row.isin === null ? null : String(row.isin),
    exchange: String(row.exchange),
    underlying: row.underlying_symbol === null ? null : String(row.underlying_symbol),
    expiry: row.expiry_date === null ? null : String(row.expiry_date),
    strikePaise: row.strike_paise === null ? null : Number(row.strike_paise),
    lotSize: row.lot_size === null ? null : Number(row.lot_size),
    optionType: row.option_type === null ? null : String(row.option_type) as PositionRecord["optionType"],
    direction, quantity, entryPricePaise, exitPricePaise, chargesPaise,
    grossPaise: pnl?.grossPaise ?? null, netPaise: pnl?.netPaise ?? null,
    reportedPnlPaise: row.reported_pnl_paise === null ? null : Number(row.reported_pnl_paise),
    source: String(row.source) as PositionRecord["source"],
    sourceFileName: row.source_file_name === null ? null : String(row.source_file_name),
    sourceRow: row.source_row === null ? null : Number(row.source_row),
    sourceReportFrom: row.source_report_from === null ? null : String(row.source_report_from),
    sourceReportTo: row.source_report_to === null ? null : String(row.source_report_to),
    importedAtUtc: row.imported_at_utc === null ? null : String(row.imported_at_utc),
    openedAtUtc: String(row.opened_at_utc), closedAtUtc: row.closed_at_utc === null ? null : String(row.closed_at_utc),
    entryTimePrecision: String(row.entry_time_precision) as PositionRecord["entryTimePrecision"],
    exitTimePrecision: row.exit_time_precision === null ? null : String(row.exit_time_precision) as PositionRecord["exitTimePrecision"],
    reason, reflection, reviewStatus: String(row.review_status) as PositionReviewStatus,
    evidence: evidenceLabel(reason, reflection), discipline: disciplineLabel(String(row.discipline_status)),
    createdAtUtc: String(row.created_at_utc), updatedAtUtc: String(row.updated_at_utc),
  };
}

export async function getPosition(client: Client, id: string, userId = DEMO_USER_ID): Promise<PositionRecord | null> {
  const result = await client.execute({ sql: `${positionSelect} WHERE p.id = ? AND a.user_id = ? LIMIT 1`, args: [id, userId] });
  return result.rows[0] ? rowToRecord(result.rows[0] as Record<string, unknown>) : null;
}

export async function listPositions(client: Client, account: AccountKind, userId = DEMO_USER_ID): Promise<PositionRecord[]> {
  const result = await client.execute({
    sql: `${positionSelect} WHERE a.user_id = ? AND a.kind = ? ORDER BY p.updated_at_utc DESC, p.id DESC`,
    args: [userId, account],
  });
  return result.rows.map((row) => rowToRecord(row as Record<string, unknown>));
}

async function persistValidatedPosition(client: Client, position: ValidatedPosition, options: PersistOptions = {}, userId = DEMO_USER_ID): Promise<PositionRecord> {
  const id = options.positionId ?? randomUUID();
  const existing = await getPosition(client, id, userId);
  if (existing) return existing;
  const entryFillId = options.entryFillId ?? randomUUID();
  const exitFillId = position.status === "closed" ? options.exitFillId ?? randomUUID() : null;
  const source = options.source ?? "manual";
  const discipline = options.discipline ?? "Unassessed";
  const reviewStatus = reviewStatusFor(position.status, position.reason, position.reflection);
  const createdAtUtc = options.createdAtUtc ?? new Date().toISOString();
  const entryCharges = position.status === "closed" ? Math.floor(position.chargesPaise / 2) : position.chargesPaise;
  const exitCharges = position.status === "closed" ? position.chargesPaise - entryCharges : null;
  const entrySide = position.direction === "long" ? "buy" : "sell";
  const exitSide = position.direction === "long" ? "sell" : "buy";
  const transaction = await client.transaction("write");
  try {
    const accountId = await findAccountId(transaction, position.account, userId);
    const instrumentId = await ensureInstrument(transaction, position, createdAtUtc);
    await transaction.execute({
      sql: `INSERT INTO positions (id, account_id, instrument_id, direction, status, entry_reason, reflection, review_status, discipline_status, created_at_utc, updated_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, accountId, instrumentId, position.direction, position.status, position.reason, position.reflection, reviewStatus, disciplineValue(discipline), createdAtUtc, createdAtUtc],
    });
    await transaction.execute({
      sql: `INSERT INTO fills (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, source_timezone, source, source_identifier, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', ?, ?, ?)`,
      args: [entryFillId, accountId, instrumentId, entrySide, position.quantity, position.entryPricePaise, entryCharges, position.entryAtUtc, source, `${id}:entry`, createdAtUtc],
    });
    await transaction.execute({ sql: "INSERT INTO position_fills (position_id, fill_id, role, sequence) VALUES (?, ?, 'entry', 0)", args: [id, entryFillId] });
    if (exitFillId && position.exitPricePaise !== null && position.exitAtUtc) {
      await transaction.execute({
        sql: `INSERT INTO fills (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, source_timezone, source, source_identifier, created_at_utc)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', ?, ?, ?)`,
        args: [exitFillId, accountId, instrumentId, exitSide, position.quantity, position.exitPricePaise, exitCharges, position.exitAtUtc, source, `${id}:exit`, createdAtUtc],
      });
      await transaction.execute({ sql: "INSERT INTO position_fills (position_id, fill_id, role, sequence) VALUES (?, ?, 'exit', 0)", args: [id, exitFillId] });
    }
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
  const saved = await getPosition(client, id, userId);
  if (!saved) throw new Error("The saved position could not be reloaded.");
  return saved;
}

export async function createPosition(client: Client, input: PositionInput, userId = DEMO_USER_ID): Promise<PositionRecord> {
  return persistValidatedPosition(client, validatePosition(input), {}, userId);
}

export async function updatePosition(client: Client, id: string, input: PositionInput, userId = DEMO_USER_ID): Promise<PositionRecord> {
  const validated = validatePosition(input);
  const current = await getPosition(client, id, userId);
  if (!current) throw new Error("This position no longer exists.");
  if (current.status === "closed" && validated.status === "open") throw new Error("A closed position cannot be reopened in this checkpoint.");

  const updatedAtUtc = new Date().toISOString();
  const evidenceChanged = validated.reason !== current.reason || validated.reflection !== current.reflection;
  const hasNewEvidence = Boolean(validated.reason || validated.reflection);
  const reviewStatus = (current.reviewStatus === "not_requested" || current.reviewStatus === "skipped")
    ? evidenceChanged && hasNewEvidence ? reviewStatusFor(validated.status, validated.reason, validated.reflection) : current.reviewStatus
    : reviewStatusFor(validated.status, validated.reason, validated.reflection);
  const entryCharges = validated.status === "closed" ? Math.floor(validated.chargesPaise / 2) : validated.chargesPaise;
  const exitCharges = validated.status === "closed" ? validated.chargesPaise - entryCharges : null;
  const entrySide = validated.direction === "long" ? "buy" : "sell";
  const exitSide = validated.direction === "long" ? "sell" : "buy";
  const transaction = await client.transaction("write");
  try {
    const owned = await transaction.execute({
      sql: `SELECT p.id FROM positions p JOIN accounts a ON a.id = p.account_id WHERE p.id = ? AND a.user_id = ?`,
      args: [id, userId],
    });
    if (!owned.rows.length) throw new Error("This position is not available in your workspace.");
    const accountId = await findAccountId(transaction, validated.account, userId);
    const instrumentId = await ensureInstrument(transaction, validated, updatedAtUtc);
    const entry = await transaction.execute({ sql: "SELECT fill_id FROM position_fills WHERE position_id = ? AND role = 'entry' AND sequence = 0", args: [id] });
    const entryFillId = String(entry.rows[0]?.fill_id ?? "");
    if (!entryFillId) throw new Error("The position entry fill is missing.");
    await transaction.execute({
      sql: `UPDATE fills SET account_id = ?, instrument_id = ?, side = ?, quantity = ?, price_paise = ?, charges_paise = ?, executed_at_utc = ? WHERE id = ?`,
      args: [accountId, instrumentId, entrySide, validated.quantity, validated.entryPricePaise, entryCharges, validated.entryAtUtc, entryFillId],
    });
    if (validated.status === "closed" && validated.exitPricePaise !== null && validated.exitAtUtc) {
      const exit = await transaction.execute({ sql: "SELECT fill_id FROM position_fills WHERE position_id = ? AND role = 'exit' AND sequence = 0", args: [id] });
      const exitFillId = exit.rows[0]?.fill_id ? String(exit.rows[0].fill_id) : randomUUID();
      if (exit.rows.length) {
        await transaction.execute({
          sql: `UPDATE fills SET account_id = ?, instrument_id = ?, side = ?, quantity = ?, price_paise = ?, charges_paise = ?, executed_at_utc = ? WHERE id = ?`,
          args: [accountId, instrumentId, exitSide, validated.quantity, validated.exitPricePaise, exitCharges, validated.exitAtUtc, exitFillId],
        });
      } else {
        await transaction.execute({
          sql: `INSERT INTO fills (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, source_timezone, source, source_identifier, created_at_utc)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', 'manual', ?, ?)`,
          args: [exitFillId, accountId, instrumentId, exitSide, validated.quantity, validated.exitPricePaise, exitCharges, validated.exitAtUtc, `${id}:exit`, updatedAtUtc],
        });
        await transaction.execute({ sql: "INSERT INTO position_fills (position_id, fill_id, role, sequence) VALUES (?, ?, 'exit', 0)", args: [id, exitFillId] });
      }
    }
    await transaction.execute({
      sql: `UPDATE positions SET account_id = ?, instrument_id = ?, direction = ?, status = ?, entry_reason = ?, reflection = ?, review_status = ?, reported_pnl_paise = NULL, updated_at_utc = ? WHERE id = ?`,
      args: [accountId, instrumentId, validated.direction, validated.status, validated.reason, validated.reflection, reviewStatus, updatedAtUtc, id],
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
  const saved = await getPosition(client, id, userId);
  if (!saved) throw new Error("The updated position could not be reloaded.");
  return saved;
}

export async function setPositionReviewStatus(client: Client, id: string, command: "track" | "skip", userId = DEMO_USER_ID): Promise<PositionRecord> {
  const current = await getPosition(client, id, userId);
  if (!current) throw new Error("This position is not available in your workspace.");
  const reviewStatus: PositionReviewStatus = command === "skip" ? "skipped" : reviewStatusFor(current.status, current.reason, current.reflection);
  await client.execute({
    sql: `UPDATE positions SET review_status = ?, updated_at_utc = ?
      WHERE id = ? AND account_id IN (SELECT id FROM accounts WHERE user_id = ?)`,
    args: [reviewStatus, new Date().toISOString(), id, userId],
  });
  const saved = await getPosition(client, id, userId);
  if (!saved) throw new Error("The review preference could not be reloaded.");
  return saved;
}

export async function ensureDemoWorkspace(client: Client): Promise<void> {
  const createdAtUtc = "2026-10-20T04:30:00.000Z";
  await client.batch([
    { sql: "INSERT OR IGNORE INTO users (id, email, display_name, password_hash, created_at_utc) VALUES (?, ?, ?, ?, ?)", args: [DEMO_USER_ID, "aarav@example.invalid", "Aarav Mehta", "checkpoint-3a-no-login", createdAtUtc] },
    { sql: "INSERT OR IGNORE INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, ?, 'actual', 'INR', ?)", args: [ACTUAL_ACCOUNT_ID, DEMO_USER_ID, "Actual trading", createdAtUtc] },
    { sql: "INSERT OR IGNORE INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, ?, 'simulation', 'INR', ?)", args: [SIMULATION_ACCOUNT_ID, DEMO_USER_ID, "Market replay", createdAtUtc] },
  ], "write");
}
