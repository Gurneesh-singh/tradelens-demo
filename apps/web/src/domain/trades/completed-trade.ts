import type { PositionDirection } from "./realised-pnl";

export type AccountKind = "actual" | "simulation";
export type InstrumentKind = "stock" | "option";
export type OptionType = "CE" | "PE";

export type CompletedTradeInput = {
  account: AccountKind;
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

export type CompletedTradeRecord = {
  id: string;
  account: AccountKind;
  instrument: InstrumentKind;
  symbol: string;
  direction: PositionDirection;
  quantity: number;
  grossPaise: number;
  netPaise: number | null;
  openedAtUtc: string;
  closedAtUtc: string;
  evidence: "Plan and reflection" | "Partial" | "Missing";
  discipline: "Followed" | "Review" | "Unassessed";
};

export type ValidatedCompletedTrade = {
  account: AccountKind;
  instrument: InstrumentKind;
  symbol: string;
  underlying: string | null;
  expiry: string | null;
  strikePaise: number | null;
  lotSize: number | null;
  optionType: "call" | "put" | null;
  direction: PositionDirection;
  quantity: number;
  entryPricePaise: number;
  exitPricePaise: number;
  chargesPaise: number;
  entryAtUtc: string;
  exitAtUtc: string;
  reason: string;
  reflection: string;
};

export class TradeValidationError extends Error {
  constructor(public readonly fieldErrors: Record<string, string>) {
    super("Please correct the highlighted trade details.");
    this.name = "TradeValidationError";
  }
}

const symbolPattern = /^[A-Z0-9][A-Z0-9.&-]{0,24}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const localDateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const moneyPattern = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/;

export function parsePaise(value: string): number | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  const match = moneyPattern.exec(normalized);
  if (!match) return null;
  const rupees = Number(match[1]);
  const paise = Number((match[2] ?? "").padEnd(2, "0"));
  const total = rupees * 100 + paise;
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

export function validateCompletedTrade(input: CompletedTradeInput): ValidatedCompletedTrade {
  const errors: Record<string, string> = {};
  if (!input || typeof input !== "object") throw new TradeValidationError({ form: "Submit a valid trade record." });
  const symbol = typeof input.symbol === "string" ? input.symbol.trim().toUpperCase() : "";
  const underlying = typeof input.underlying === "string" ? input.underlying.trim().toUpperCase() : "";
  const quantity = Number(input.quantity);
  const lotSize = Number(input.lotSize);
  const entryPricePaise = parsePaise(input.entryPrice);
  const exitPricePaise = parsePaise(input.exitPrice);
  const chargesPaise = parsePaise(input.charges);
  const strikePaise = parsePaise(input.strike);
  const entryAtUtc = localIndiaTimeToUtc(input.entryTime);
  const exitAtUtc = localIndiaTimeToUtc(input.exitTime);

  if (input.account !== "actual" && input.account !== "simulation") errors.account = "Choose a valid account.";
  if (input.instrument !== "stock" && input.instrument !== "option") errors.instrument = "Choose stock or option.";
  if (input.direction !== "long" && input.direction !== "short") errors.direction = "Choose long or short.";
  if (!Number.isSafeInteger(quantity) || quantity < 1) errors.quantity = "Quantity must be a positive whole number.";
  if (entryPricePaise === null || entryPricePaise <= 0) errors.entryPrice = "Enter a valid positive price with up to two decimals.";
  if (exitPricePaise === null || exitPricePaise < 0) errors.exitPrice = "Enter a valid price with up to two decimals.";
  if (chargesPaise === null) errors.charges = "Record charges; enter 0 only when zero is confirmed.";
  if (!entryAtUtc) errors.entryTime = "Enter a valid entry date and time.";
  if (!exitAtUtc) errors.exitTime = "Enter a valid exit date and time.";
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

  if (Object.keys(errors).length > 0) throw new TradeValidationError(errors);

  return {
    account: input.account,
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
    exitPricePaise: exitPricePaise!,
    chargesPaise: chargesPaise!,
    entryAtUtc: entryAtUtc!,
    exitAtUtc: exitAtUtc!,
    reason,
    reflection,
  };
}
