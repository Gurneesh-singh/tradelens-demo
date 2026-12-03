import type { PositionDirection } from "./realised-pnl";

export type AccountKind = "actual" | "simulation";
export type InstrumentKind = "stock" | "option";
export type OptionType = "CE" | "PE";
export type PositionStatus = "open" | "closed";
export type PositionReviewStatus = "not_requested" | "pending" | "complete" | "skipped";

export type PositionInput = {
  account: AccountKind;
  status: PositionStatus;
  instrument: InstrumentKind;
  symbol: string;
  underlying: string;
  expiry: string;
  strike: string;
  lotSize: string;
  optionType: OptionType;
  direction: PositionDirection;
  quantity: string;
  entryPrice: string;
  exitPrice: string;
  charges: string;
  entryTime: string;
  exitTime: string;
  reason: string;
  reflection: string;
};

export type PositionRecord = {
  id: string;
  account: AccountKind;
  status: PositionStatus;
  instrument: InstrumentKind;
  symbol: string;
  displayName: string | null;
  isin: string | null;
  exchange: string;
  underlying: string | null;
  expiry: string | null;
  strikePaise: number | null;
  lotSize: number | null;
  optionType: "call" | "put" | null;
  direction: PositionDirection;
  quantity: number;
  entryPricePaise: number;
  exitPricePaise: number | null;
  chargesPaise: number | null;
  grossPaise: number | null;
  netPaise: number | null;
  reportedPnlPaise: number | null;
  source: "manual" | "groww" | "replay" | "seed";
  sourceFileName: string | null;
  sourceRow: number | null;
  sourceReportFrom: string | null;
  sourceReportTo: string | null;
  importedAtUtc: string | null;
  openedAtUtc: string;
  closedAtUtc: string | null;
  entryTimePrecision: "date" | "time";
  exitTimePrecision: "date" | "time" | null;
  reason: string;
  reflection: string;
  reviewStatus: PositionReviewStatus;
  evidence: "Plan and reflection" | "Partial" | "Missing";
  discipline: "Followed" | "Review" | "Unassessed";
  createdAtUtc: string;
  updatedAtUtc: string;
};

export type ValidatedPosition = Omit<PositionInput,
  "symbol" | "underlying" | "expiry" | "strike" | "lotSize" | "optionType" | "quantity" | "entryPrice" | "exitPrice" | "charges" | "entryTime" | "exitTime"
> & {
  symbol: string;
  underlying: string | null;
  expiry: string | null;
  strikePaise: number | null;
  lotSize: number | null;
  optionType: "call" | "put" | null;
  quantity: number;
  entryPricePaise: number;
  exitPricePaise: number | null;
  chargesPaise: number;
  entryAtUtc: string;
  exitAtUtc: string | null;
};

export class PositionValidationError extends Error {
  constructor(public readonly fieldErrors: Record<string, string>) {
    super("Please correct the highlighted position details.");
    this.name = "PositionValidationError";
  }
}

const symbolPattern = /^[A-Z0-9][A-Z0-9.&-]{0,24}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const localDateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const moneyPattern = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/;

export function parsePaise(value: string): number | null {
  if (typeof value !== "string") return null;
  const match = moneyPattern.exec(value.trim());
  if (!match) return null;
  const total = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(total) ? total : null;
}

function localIndiaTimeToUtc(value: string): string | null {
  if (!localDateTimePattern.test(value)) return null;
  const date = new Date(`${value}:00+05:30`);
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}

function validCalendarDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validatePosition(input: PositionInput): ValidatedPosition {
  const errors: Record<string, string> = {};
  if (!input || typeof input !== "object") throw new PositionValidationError({ form: "Submit a valid position record." });
  const symbol = typeof input.symbol === "string" ? input.symbol.trim().toUpperCase() : "";
  const underlying = typeof input.underlying === "string" ? input.underlying.trim().toUpperCase() : "";
  const quantity = Number(input.quantity);
  const lotSize = Number(input.lotSize);
  const entryPricePaise = parsePaise(input.entryPrice);
  const exitPricePaise = input.exitPrice.trim() ? parsePaise(input.exitPrice) : null;
  const chargesPaise = parsePaise(input.charges);
  const strikePaise = parsePaise(input.strike);
  const entryAtUtc = localIndiaTimeToUtc(input.entryTime);
  const exitAtUtc = input.exitTime.trim() ? localIndiaTimeToUtc(input.exitTime) : null;

  if (input.account !== "actual" && input.account !== "simulation") errors.account = "Choose a valid account.";
  if (input.status !== "open" && input.status !== "closed") errors.status = "Choose open or closed.";
  if (input.instrument !== "stock" && input.instrument !== "option") errors.instrument = "Choose stock or option.";
  if (input.direction !== "long" && input.direction !== "short") errors.direction = "Choose long or short.";
  if (!Number.isSafeInteger(quantity) || quantity < 1) errors.quantity = "Quantity must be a positive whole number.";
  if (entryPricePaise === null || entryPricePaise <= 0) errors.entryPrice = "Enter a valid positive price with up to two decimals.";
  if (chargesPaise === null) errors.charges = "Record charges; enter 0 only when zero is confirmed.";
  if (!entryAtUtc) errors.entryTime = "Enter a valid entry date and time.";
  if (input.status === "closed") {
    if (exitPricePaise === null || exitPricePaise < 0) errors.exitPrice = "A closed position needs a valid exit price.";
    if (!exitAtUtc) errors.exitTime = "A closed position needs a valid exit date and time.";
  } else {
    if (input.exitPrice.trim()) errors.exitPrice = "Keep exit price empty while the position is open.";
    if (input.exitTime.trim()) errors.exitTime = "Keep exit time empty while the position is open.";
  }
  if (entryAtUtc && exitAtUtc && exitAtUtc <= entryAtUtc) errors.exitTime = "Exit time must be after entry time.";

  if (input.instrument === "stock") {
    if (!symbolPattern.test(symbol)) errors.symbol = "Use a valid exchange symbol, for example RELIANCE.";
  } else if (input.instrument === "option") {
    if (!symbolPattern.test(underlying)) errors.underlying = "Use a valid underlying symbol, for example NIFTY.";
    if (!validCalendarDate(input.expiry)) errors.expiry = "Choose a valid expiry date.";
    if (strikePaise === null || strikePaise <= 0) errors.strike = "Enter a valid positive strike with up to two decimals.";
    if (!Number.isSafeInteger(lotSize) || lotSize < 1) errors.lotSize = "Lot size must be a positive whole number.";
    if (Number.isSafeInteger(quantity) && Number.isSafeInteger(lotSize) && lotSize > 0 && quantity % lotSize !== 0) errors.quantity = "Option quantity must be a whole multiple of the lot size.";
    if (input.optionType !== "CE" && input.optionType !== "PE") errors.optionType = "Choose call or put.";
  }

  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const reflection = typeof input.reflection === "string" ? input.reflection.trim() : "";
  if (reason.length > 2_000) errors.reason = "Keep the entry reason under 2,000 characters.";
  if (reflection.length > 2_000) errors.reflection = "Keep the reflection under 2,000 characters.";
  if (Object.keys(errors).length) throw new PositionValidationError(errors);

  return {
    account: input.account,
    status: input.status,
    instrument: input.instrument,
    symbol: input.instrument === "stock" ? symbol : `${underlying} ${input.strike.trim()} ${input.optionType}`,
    underlying: input.instrument === "option" ? underlying : null,
    expiry: input.instrument === "option" ? input.expiry : null,
    strikePaise: input.instrument === "option" ? strikePaise : null,
    lotSize: input.instrument === "option" ? lotSize : null,
    optionType: input.instrument === "option" ? (input.optionType === "CE" ? "call" : "put") : null,
    direction: input.direction,
    quantity,
    entryPricePaise: entryPricePaise!,
    exitPricePaise: input.status === "closed" ? exitPricePaise : null,
    chargesPaise: chargesPaise!,
    entryAtUtc: entryAtUtc!,
    exitAtUtc: input.status === "closed" ? exitAtUtc : null,
    reason,
    reflection,
  };
}
