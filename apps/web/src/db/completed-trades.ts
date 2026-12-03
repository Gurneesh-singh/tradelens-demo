import { createHash, randomUUID } from "node:crypto";
import type { Client, Transaction } from "@libsql/client";
import {
  type AccountKind,
  type CompletedTradeInput,
  type CompletedTradeRecord,
  type ValidatedCompletedTrade,
  validateCompletedTrade,
} from "../domain/trades/completed-trade";
import { calculateRealisedPnl } from "../domain/trades/realised-pnl";

export const DEMO_USER_ID = "demo-user-aarav";
const ACTUAL_ACCOUNT_ID = "demo-account-actual";
const SIMULATION_ACCOUNT_ID = "demo-account-simulation";

type Executor = Pick<Client, "execute"> | Pick<Transaction, "execute">;
type Discipline = CompletedTradeRecord["discipline"];

type PersistOptions = {
  tradeId?: string;
  entryFillId?: string;
  exitFillId?: string;
  source?: "manual" | "seed";
  discipline?: Discipline;
  createdAtUtc?: string;
};

function stableInstrumentId(trade: ValidatedCompletedTrade): string {
  const identity = [trade.instrument, trade.symbol, trade.underlying, trade.expiry, trade.strikePaise, trade.optionType, trade.lotSize].join("|");
  return `instrument-${createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
}

function evidenceLabel(reason: string, reflection: string): CompletedTradeRecord["evidence"] {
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

async function findAccountId(executor: Executor, kind: AccountKind): Promise<string> {
  const result = await executor.execute({
    sql: "SELECT id FROM accounts WHERE user_id = ? AND kind = ? LIMIT 1",
    args: [DEMO_USER_ID, kind],
  });
  const accountId = result.rows[0]?.id;
  if (!accountId) throw new Error(`The ${kind} demo account is not available.`);
  return String(accountId);
}

async function ensureInstrument(executor: Executor, trade: ValidatedCompletedTrade, createdAtUtc: string): Promise<string> {
  const id = stableInstrumentId(trade);
  await executor.execute({
    sql: `INSERT OR IGNORE INTO instruments
      (id, instrument_type, exchange, symbol, underlying_symbol, expiry_date, strike_paise, option_type, lot_size, created_at_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      trade.instrument,
      trade.instrument === "stock" ? "NSE" : "NFO",
      trade.symbol,
      trade.underlying,
      trade.expiry,
      trade.strikePaise,
      trade.optionType,
      trade.lotSize,
      createdAtUtc,
    ],
  });
  return id;
}

function recordFromValidated(id: string, trade: ValidatedCompletedTrade, discipline: Discipline): CompletedTradeRecord {
  const pnl = calculateRealisedPnl({
    direction: trade.direction,
    quantity: trade.quantity,
    entryPricePaise: trade.entryPricePaise,
    exitPricePaise: trade.exitPricePaise,
    allocatedChargesPaise: trade.chargesPaise,
  });
  return {
    id,
    account: trade.account,
    instrument: trade.instrument,
    symbol: trade.symbol,
    direction: trade.direction,
    quantity: trade.quantity,
    grossPaise: pnl.grossPaise,
    netPaise: pnl.netPaise,
    openedAtUtc: trade.entryAtUtc,
    closedAtUtc: trade.exitAtUtc,
    evidence: evidenceLabel(trade.reason, trade.reflection),
    discipline,
  };
}

async function persistValidatedTrade(client: Client, trade: ValidatedCompletedTrade, options: PersistOptions = {}): Promise<CompletedTradeRecord> {
  const id = options.tradeId ?? randomUUID();
  const existing = await client.execute({ sql: "SELECT id FROM completed_trades WHERE id = ?", args: [id] });
  if (existing.rows.length > 0) {
    const records = await listCompletedTrades(client, trade.account);
    const record = records.find((candidate) => candidate.id === id);
    if (!record) throw new Error("The existing trade could not be reloaded.");
    return record;
  }

  const entryFillId = options.entryFillId ?? randomUUID();
  const exitFillId = options.exitFillId ?? randomUUID();
  const source = options.source ?? "manual";
  const discipline = options.discipline ?? "Unassessed";
  const createdAtUtc = options.createdAtUtc ?? new Date().toISOString();
  const entryChargesPaise = Math.floor(trade.chargesPaise / 2);
  const exitChargesPaise = trade.chargesPaise - entryChargesPaise;
  const entrySide = trade.direction === "long" ? "buy" : "sell";
  const exitSide = trade.direction === "long" ? "sell" : "buy";
  const transaction = await client.transaction("write");

  try {
    const accountId = await findAccountId(transaction, trade.account);
    const instrumentId = await ensureInstrument(transaction, trade, createdAtUtc);
    await transaction.execute({
      sql: `INSERT INTO fills
        (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, source_timezone, source, source_identifier, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', ?, ?, ?)`,
      args: [entryFillId, accountId, instrumentId, entrySide, trade.quantity, trade.entryPricePaise, entryChargesPaise, trade.entryAtUtc, source, `${id}:entry`, createdAtUtc],
    });
    await transaction.execute({
      sql: `INSERT INTO fills
        (id, account_id, instrument_id, side, quantity, price_paise, charges_paise, executed_at_utc, source_timezone, source, source_identifier, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', ?, ?, ?)`,
      args: [exitFillId, accountId, instrumentId, exitSide, trade.quantity, trade.exitPricePaise, exitChargesPaise, trade.exitAtUtc, source, `${id}:exit`, createdAtUtc],
    });
    await transaction.execute({
      sql: `INSERT INTO completed_trades
        (id, account_id, instrument_id, entry_fill_id, exit_fill_id, direction, entry_reason, reflection, discipline_status, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, accountId, instrumentId, entryFillId, exitFillId, trade.direction, trade.reason, trade.reflection, disciplineValue(discipline), createdAtUtc],
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }

  return recordFromValidated(id, trade, discipline);
}

export async function createCompletedTrade(client: Client, input: CompletedTradeInput): Promise<CompletedTradeRecord> {
  return persistValidatedTrade(client, validateCompletedTrade(input));
}

export async function listCompletedTrades(client: Client, account: AccountKind): Promise<CompletedTradeRecord[]> {
  const result = await client.execute({
    sql: `SELECT
        ct.id, a.kind AS account_kind, i.instrument_type, i.symbol, ct.direction, ef.quantity,
        ef.price_paise AS entry_price_paise, xf.price_paise AS exit_price_paise,
        ef.charges_paise AS entry_charges_paise, xf.charges_paise AS exit_charges_paise,
        ef.executed_at_utc AS opened_at_utc, xf.executed_at_utc AS closed_at_utc,
        ct.entry_reason, ct.reflection, ct.discipline_status
      FROM completed_trades ct
      JOIN accounts a ON a.id = ct.account_id
      JOIN instruments i ON i.id = ct.instrument_id
      JOIN fills ef ON ef.id = ct.entry_fill_id
      JOIN fills xf ON xf.id = ct.exit_fill_id
      WHERE a.user_id = ? AND a.kind = ?
      ORDER BY xf.executed_at_utc DESC, ct.id DESC`,
    args: [DEMO_USER_ID, account],
  });

  return result.rows.map((row) => {
    const direction = String(row.direction) as ValidatedCompletedTrade["direction"];
    const quantity = Number(row.quantity);
    const entryPricePaise = Number(row.entry_price_paise);
    const exitPricePaise = Number(row.exit_price_paise);
    const entryCharges = row.entry_charges_paise === null ? null : Number(row.entry_charges_paise);
    const exitCharges = row.exit_charges_paise === null ? null : Number(row.exit_charges_paise);
    const gross = calculateRealisedPnl({ direction, quantity, entryPricePaise, exitPricePaise, allocatedChargesPaise: 0 }).grossPaise;
    const net = entryCharges === null || exitCharges === null
      ? null
      : calculateRealisedPnl({ direction, quantity, entryPricePaise, exitPricePaise, allocatedChargesPaise: entryCharges + exitCharges }).netPaise;
    const reason = String(row.entry_reason);
    const reflection = String(row.reflection);
    return {
      id: String(row.id),
      account: String(row.account_kind) as AccountKind,
      instrument: String(row.instrument_type) as CompletedTradeRecord["instrument"],
      symbol: String(row.symbol),
      direction,
      quantity,
      grossPaise: gross,
      netPaise: net,
      openedAtUtc: String(row.opened_at_utc),
      closedAtUtc: String(row.closed_at_utc),
      evidence: evidenceLabel(reason, reflection),
      discipline: disciplineLabel(String(row.discipline_status)),
    };
  });
}

const seedTrades: Array<{ id: string; input: CompletedTradeInput; discipline: Discipline }> = [
  {
    id: "seed-trade-reliance",
    discipline: "Followed",
    input: { account: "actual", instrument: "stock", symbol: "RELIANCE", underlying: "", expiry: "", strike: "", lotSize: "", optionType: "CE", direction: "long", quantity: "10", entryPrice: "2435", exitPrice: "2759", charges: "42", entryTime: "2026-10-24T10:18", exitTime: "2026-10-24T13:14", reason: "Opening-range breakout with volume confirmation.", reflection: "Followed the planned exit without adding to the position." },
  },
  {
    id: "seed-trade-nifty-option",
    discipline: "Review",
    input: { account: "actual", instrument: "option", symbol: "", underlying: "NIFTY", expiry: "2026-10-29", strike: "25200", lotSize: "50", optionType: "CE", direction: "long", quantity: "50", entryPrice: "100", exitPrice: "138.50", charges: "50", entryTime: "2026-10-24T11:07", exitTime: "2026-10-24T12:02", reason: "Index reclaimed the morning range.", reflection: "" },
  },
  {
    id: "seed-trade-hdfcbank",
    discipline: "Followed",
    input: { account: "actual", instrument: "stock", symbol: "HDFCBANK", underlying: "", expiry: "", strike: "", lotSize: "", optionType: "CE", direction: "long", quantity: "8", entryPrice: "1700", exitPrice: "1590", charges: "40", entryTime: "2026-10-23T14:22", exitTime: "2026-10-23T15:10", reason: "Retest of intraday support.", reflection: "Stopped out at the planned invalidation level." },
  },
  {
    id: "seed-trade-banknifty-option",
    discipline: "Unassessed",
    input: { account: "simulation", instrument: "option", symbol: "", underlying: "BANKNIFTY", expiry: "2026-10-29", strike: "51800", lotSize: "30", optionType: "PE", direction: "short", quantity: "30", entryPrice: "260", exitPrice: "236", charges: "35", entryTime: "2026-10-22T12:40", exitTime: "2026-10-22T13:35", reason: "Replay practice: volatility faded after the rejection.", reflection: "Exited on the next planned checkpoint." },
  },
];

export async function ensureDemoWorkspace(client: Client): Promise<void> {
  const createdAtUtc = "2026-10-20T04:30:00.000Z";
  await client.batch([
    {
      sql: `INSERT OR IGNORE INTO users (id, email, display_name, password_hash, created_at_utc) VALUES (?, ?, ?, ?, ?)`,
      args: [DEMO_USER_ID, "aarav@example.invalid", "Aarav Mehta", "checkpoint-2-no-login", createdAtUtc],
    },
    {
      sql: `INSERT OR IGNORE INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, ?, 'actual', 'INR', ?)`,
      args: [ACTUAL_ACCOUNT_ID, DEMO_USER_ID, "Actual trading", createdAtUtc],
    },
    {
      sql: `INSERT OR IGNORE INTO accounts (id, user_id, name, kind, base_currency, created_at_utc) VALUES (?, ?, ?, 'simulation', 'INR', ?)`,
      args: [SIMULATION_ACCOUNT_ID, DEMO_USER_ID, "Market replay", createdAtUtc],
    },
  ], "write");

  for (const seed of seedTrades) {
    await persistValidatedTrade(client, validateCompletedTrade(seed.input), {
      tradeId: seed.id,
      entryFillId: `${seed.id}-entry`,
      exitFillId: `${seed.id}-exit`,
      source: "seed",
      discipline: seed.discipline,
      createdAtUtc,
    });
  }
}
