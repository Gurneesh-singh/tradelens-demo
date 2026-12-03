import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(), email: text("email").notNull().unique(), displayName: text("display_name").notNull(), passwordHash: text("password_hash").notNull(), createdAtUtc: text("created_at_utc").notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAtUtc: text("expires_at_utc").notNull(),
  createdAtUtc: text("created_at_utc").notNull(),
}, (table) => [index("sessions_user_expiry_idx").on(table.userId, table.expiresAtUtc)]);

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), name: text("name").notNull(), kind: text("kind", { enum: ["actual", "simulation"] }).notNull(), baseCurrency: text("base_currency").notNull().default("INR"), createdAtUtc: text("created_at_utc").notNull(),
}, (table) => [index("accounts_user_id_idx").on(table.userId), check("accounts_kind_check", sql`${table.kind} IN ('actual', 'simulation')`), check("accounts_currency_check", sql`${table.baseCurrency} = 'INR'`)]);

export const instruments = sqliteTable("instruments", {
  id: text("id").primaryKey(), instrumentType: text("instrument_type", { enum: ["stock", "option"] }).notNull(), exchange: text("exchange").notNull(), symbol: text("symbol").notNull(), isin: text("isin"), displayName: text("display_name"), underlyingSymbol: text("underlying_symbol"), expiryDate: text("expiry_date"), strikePaise: integer("strike_paise"), optionType: text("option_type", { enum: ["call", "put"] }), lotSize: integer("lot_size"), createdAtUtc: text("created_at_utc").notNull(),
}, (table) => [
  index("instruments_symbol_idx").on(table.exchange, table.symbol),
  uniqueIndex("instruments_isin_idx").on(table.isin).where(sql`${table.isin} IS NOT NULL`),
  check("instruments_type_check", sql`${table.instrumentType} IN ('stock', 'option')`),
  check("instruments_option_fields_check", sql`${table.instrumentType} = 'stock' OR (${table.underlyingSymbol} IS NOT NULL AND ${table.expiryDate} IS NOT NULL AND ${table.strikePaise} IS NOT NULL AND ${table.optionType} IS NOT NULL)`),
  check("instruments_lot_size_check", sql`${table.lotSize} IS NULL OR ${table.lotSize} > 0`),
]);

export const fills = sqliteTable("fills", {
  id: text("id").primaryKey(), accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }), instrumentId: text("instrument_id").notNull().references(() => instruments.id, { onDelete: "restrict" }), side: text("side", { enum: ["buy", "sell"] }).notNull(), quantity: integer("quantity").notNull(), pricePaise: integer("price_paise").notNull(), chargesPaise: integer("charges_paise"), executedAtUtc: text("executed_at_utc").notNull(), executedAtPrecision: text("executed_at_precision", { enum: ["date", "time"] }).notNull().default("time"), sourceTimezone: text("source_timezone").notNull(), source: text("source", { enum: ["manual", "groww", "replay", "seed"] }).notNull(), sourceIdentifier: text("source_identifier"), createdAtUtc: text("created_at_utc").notNull(),
}, (table) => [index("fills_account_time_idx").on(table.accountId, table.executedAtUtc), index("fills_instrument_idx").on(table.instrumentId), uniqueIndex("fills_source_identity_idx").on(table.accountId, table.source, table.sourceIdentifier).where(sql`${table.sourceIdentifier} IS NOT NULL`), check("fills_side_check", sql`${table.side} IN ('buy', 'sell')`), check("fills_quantity_check", sql`${table.quantity} > 0`), check("fills_price_check", sql`${table.pricePaise} >= 0`)]);

export const completedTrades = sqliteTable("completed_trades", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  instrumentId: text("instrument_id").notNull().references(() => instruments.id, { onDelete: "restrict" }),
  entryFillId: text("entry_fill_id").notNull().unique().references(() => fills.id, { onDelete: "restrict" }),
  exitFillId: text("exit_fill_id").notNull().unique().references(() => fills.id, { onDelete: "restrict" }),
  direction: text("direction", { enum: ["long", "short"] }).notNull(),
  entryReason: text("entry_reason").notNull().default(""),
  reflection: text("reflection").notNull().default(""),
  disciplineStatus: text("discipline_status", { enum: ["followed", "review", "unassessed"] }).notNull().default("unassessed"),
  reportedPnlPaise: integer("reported_pnl_paise"),
  createdAtUtc: text("created_at_utc").notNull(),
}, (table) => [
  index("completed_trades_account_exit_idx").on(table.accountId, table.exitFillId),
  index("completed_trades_instrument_idx").on(table.instrumentId),
  check("completed_trades_direction_check", sql`${table.direction} IN ('long', 'short')`),
  check("completed_trades_discipline_check", sql`${table.disciplineStatus} IN ('followed', 'review', 'unassessed')`),
]);

export const positions = sqliteTable("positions", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  instrumentId: text("instrument_id").notNull().references(() => instruments.id, { onDelete: "restrict" }),
  direction: text("direction", { enum: ["long", "short"] }).notNull(),
  status: text("status", { enum: ["open", "closed"] }).notNull(),
  entryReason: text("entry_reason").notNull().default(""),
  reflection: text("reflection").notNull().default(""),
  reviewStatus: text("review_status", { enum: ["not_requested", "pending", "complete", "skipped"] }).notNull().default("pending"),
  disciplineStatus: text("discipline_status", { enum: ["followed", "review", "unassessed"] }).notNull().default("unassessed"),
  createdAtUtc: text("created_at_utc").notNull(),
  updatedAtUtc: text("updated_at_utc").notNull(),
}, (table) => [
  index("positions_account_status_idx").on(table.accountId, table.status, table.updatedAtUtc),
  index("positions_account_review_idx").on(table.accountId, table.reviewStatus, table.updatedAtUtc),
  index("positions_instrument_idx").on(table.instrumentId),
  check("positions_direction_check", sql`${table.direction} IN ('long', 'short')`),
  check("positions_status_check", sql`${table.status} IN ('open', 'closed')`),
  check("positions_review_check", sql`${table.reviewStatus} IN ('not_requested', 'pending', 'complete', 'skipped')`),
  check("positions_discipline_check", sql`${table.disciplineStatus} IN ('followed', 'review', 'unassessed')`),
]);

export const positionFills = sqliteTable("position_fills", {
  positionId: text("position_id").notNull().references(() => positions.id, { onDelete: "cascade" }),
  fillId: text("fill_id").notNull().unique().references(() => fills.id, { onDelete: "restrict" }),
  role: text("role", { enum: ["entry", "exit"] }).notNull(),
  sequence: integer("sequence").notNull(),
}, (table) => [
  uniqueIndex("position_fills_position_fill_idx").on(table.positionId, table.fillId),
  uniqueIndex("position_fills_position_role_sequence_idx").on(table.positionId, table.role, table.sequence),
  index("position_fills_position_role_idx").on(table.positionId, table.role, table.sequence),
  check("position_fills_role_check", sql`${table.role} IN ('entry', 'exit')`),
  check("position_fills_sequence_check", sql`${table.sequence} >= 0`),
]);

export const journalSessions = sqliteTable("journal_sessions", {
  id: text("id").primaryKey(),
  positionId: text("position_id").notNull().references(() => positions.id, { onDelete: "cascade" }),
  stage: text("stage", { enum: ["entry", "exit"] }).notNull(),
  status: text("status", { enum: ["draft", "confirmed"] }).notNull(),
  questionVersion: text("question_version").notNull(),
  currentStep: integer("current_step").notNull().default(0),
  createdAtUtc: text("created_at_utc").notNull(),
  updatedAtUtc: text("updated_at_utc").notNull(),
  confirmedAtUtc: text("confirmed_at_utc"),
}, (table) => [
  uniqueIndex("journal_sessions_position_stage_idx").on(table.positionId, table.stage),
  index("journal_sessions_status_idx").on(table.status, table.updatedAtUtc),
  check("journal_sessions_stage_check", sql`${table.stage} IN ('entry', 'exit')`),
  check("journal_sessions_status_check", sql`${table.status} IN ('draft', 'confirmed')`),
  check("journal_sessions_step_check", sql`${table.currentStep} >= 0 AND ${table.currentStep} <= 5`),
]);

export const journalAnswers = sqliteTable("journal_answers", {
  sessionId: text("session_id").notNull().references(() => journalSessions.id, { onDelete: "cascade" }),
  questionKey: text("question_key").notNull(),
  responseStatus: text("response_status", { enum: ["answered", "skipped"] }).notNull(),
  answerText: text("answer_text"),
  updatedAtUtc: text("updated_at_utc").notNull(),
}, (table) => [
  uniqueIndex("journal_answers_session_question_idx").on(table.sessionId, table.questionKey),
  index("journal_answers_session_idx").on(table.sessionId),
  check("journal_answers_response_check", sql`${table.responseStatus} IN ('answered', 'skipped')`),
]);
