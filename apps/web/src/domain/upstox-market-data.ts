export type ReplayCandle = {
  timestampUtc: string;
  openPaise: number;
  highPaise: number;
  lowPaise: number;
  closePaise: number;
  volume: number;
  openInterest: number | null;
};

export type UpstoxInstrument = {
  instrumentKey: string;
  name: string;
  tradingSymbol: string;
  segment: string;
  exchange: string;
  instrumentType: string;
  expiry: string | null;
  strikePrice: number | null;
};

export type UpstoxReplayRequestInput = { instrumentKey: string; sessionDate: string };
export type UpstoxHistoricalRequest = { instrumentKey: string; fromDate: string; toDate: string };

export class UpstoxMarketDataValidationError extends Error {}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MINIMUM_HISTORY_DATE = "2022-01-01";
const MAX_CANDLES_PER_RESPONSE = 2_000;
const MAX_INSTRUMENT_RESULTS = 30;

export function dateKeyInIndia(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function validateIsoDate(value: unknown): string {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) throw new UpstoxMarketDataValidationError("Choose a valid replay date.");
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new UpstoxMarketDataValidationError("Choose a valid replay date.");
  return value;
}

export function validateUpstoxInstrumentQuery(value: unknown): string {
  if (typeof value !== "string") throw new UpstoxMarketDataValidationError("Enter a symbol or company name.");
  const query = value.trim().replace(/\s+/g, " ");
  if (query.length < 2 || query.length > 50) throw new UpstoxMarketDataValidationError("Search with 2 to 50 characters.");
  if (!/^[a-zA-Z0-9 .&_\-]+$/.test(query)) throw new UpstoxMarketDataValidationError("Use letters, numbers, spaces, dots, ampersands, hyphens, or underscores in the search.");
  return query;
}

export function validateUpstoxReplayRequest(value: unknown): UpstoxHistoricalRequest {
  if (!value || typeof value !== "object") throw new UpstoxMarketDataValidationError("Choose an Upstox instrument and replay date.");
  const input = value as Partial<UpstoxReplayRequestInput>;
  const instrumentKey = typeof input.instrumentKey === "string" ? input.instrumentKey.trim() : "";
  if (instrumentKey.length < 5 || instrumentKey.length > 160 || !/^[A-Z0-9_]+\|[A-Za-z0-9 .&_\-]+$/.test(instrumentKey)) {
    throw new UpstoxMarketDataValidationError("Choose a valid instrument from the Upstox search results.");
  }
  const sessionDate = validateIsoDate(input.sessionDate);
  if (sessionDate < MINIMUM_HISTORY_DATE) throw new UpstoxMarketDataValidationError("Upstox one-minute history is available from January 2022 onward.");
  if (sessionDate > dateKeyInIndia()) throw new UpstoxMarketDataValidationError("Replay data cannot be requested for a future date.");
  return { instrumentKey, fromDate: sessionDate, toDate: sessionDate };
}

function requiredString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim() === "") throw new UpstoxMarketDataValidationError("Upstox returned an incomplete instrument result.");
  return value.trim();
}

export function parseUpstoxInstrumentSearchResponse(value: unknown): UpstoxInstrument[] {
  if (!value || typeof value !== "object") throw new UpstoxMarketDataValidationError("Upstox returned an unreadable instrument response.");
  const data = (value as { data?: unknown }).data;
  if (!Array.isArray(data)) throw new UpstoxMarketDataValidationError("Upstox returned an unreadable instrument response.");
  if (data.length > MAX_INSTRUMENT_RESULTS) throw new UpstoxMarketDataValidationError("Upstox returned more instrument results than this bounded search accepts.");
  const keys = new Set<string>();
  return data.map((item) => {
    if (!item || typeof item !== "object") throw new UpstoxMarketDataValidationError("Upstox returned an invalid instrument result.");
    const record = item as Record<string, unknown>;
    const instrumentKey = requiredString(record, "instrument_key");
    if (!/^[A-Z0-9_]+\|[A-Za-z0-9 .&_\-]+$/.test(instrumentKey) || keys.has(instrumentKey)) throw new UpstoxMarketDataValidationError("Upstox returned an invalid or duplicate instrument key.");
    keys.add(instrumentKey);
    const strike = record.strike_price;
    return {
      instrumentKey,
      name: requiredString(record, "name"),
      tradingSymbol: requiredString(record, "trading_symbol"),
      segment: requiredString(record, "segment"),
      exchange: requiredString(record, "exchange"),
      instrumentType: requiredString(record, "instrument_type"),
      expiry: typeof record.expiry === "string" && record.expiry.trim() ? record.expiry.trim() : null,
      strikePrice: typeof strike === "number" && Number.isFinite(strike) ? strike : null,
    };
  });
}

function priceToPaise(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) throw new UpstoxMarketDataValidationError(`Upstox returned an invalid ${field} price.`);
  const paise = Math.round(value * 100);
  if (!Number.isSafeInteger(paise)) throw new UpstoxMarketDataValidationError(`Upstox returned an unsupported ${field} price.`);
  return paise;
}

function nonNegativeInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new UpstoxMarketDataValidationError(`Upstox returned invalid ${field}.`);
  return value;
}

export function parseUpstoxHistoricalResponse(value: unknown): ReplayCandle[] {
  if (!value || typeof value !== "object") throw new UpstoxMarketDataValidationError("Upstox returned an unreadable candle response.");
  const data = (value as { data?: unknown }).data;
  const candles = data && typeof data === "object" ? (data as { candles?: unknown }).candles : undefined;
  if (!Array.isArray(candles)) throw new UpstoxMarketDataValidationError("Upstox returned an unreadable candle response.");
  if (candles.length > MAX_CANDLES_PER_RESPONSE) throw new UpstoxMarketDataValidationError("Upstox returned more candles than this bounded preview accepts.");
  const timestamps = new Set<string>();
  const parsed = candles.map((row) => {
    if (!Array.isArray(row) || row.length < 6) throw new UpstoxMarketDataValidationError("Upstox returned an incomplete candle.");
    const timestamp = typeof row[0] === "string" ? new Date(row[0]) : new Date(Number.NaN);
    if (Number.isNaN(timestamp.getTime())) throw new UpstoxMarketDataValidationError("Upstox returned an invalid candle timestamp.");
    const timestampUtc = timestamp.toISOString();
    if (timestamps.has(timestampUtc)) throw new UpstoxMarketDataValidationError("Upstox returned a duplicate candle timestamp.");
    timestamps.add(timestampUtc);
    const openPaise = priceToPaise(row[1], "open");
    const highPaise = priceToPaise(row[2], "high");
    const lowPaise = priceToPaise(row[3], "low");
    const closePaise = priceToPaise(row[4], "close");
    if (highPaise < Math.max(openPaise, closePaise) || lowPaise > Math.min(openPaise, closePaise) || highPaise < lowPaise) throw new UpstoxMarketDataValidationError("Upstox returned an internally inconsistent OHLC candle.");
    return {
      timestampUtc,
      openPaise,
      highPaise,
      lowPaise,
      closePaise,
      volume: nonNegativeInteger(row[5], "candle volume"),
      openInterest: row[6] == null ? null : nonNegativeInteger(row[6], "open interest"),
    };
  });
  return parsed.sort((left, right) => left.timestampUtc.localeCompare(right.timestampUtc));
}
