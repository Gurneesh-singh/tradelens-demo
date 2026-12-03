"use server";

import { AuthError, requireUser } from "@/auth";
import {
  UpstoxMarketDataValidationError,
  validateUpstoxInstrumentQuery,
  validateUpstoxReplayRequest,
  type ReplayCandle,
  type UpstoxInstrument,
  type UpstoxReplayRequestInput,
} from "@/domain/upstox-market-data";
import {
  fetchUpstoxHistoricalCandles,
  searchUpstoxInstruments,
  UpstoxMarketDataProviderError,
} from "@/server/upstox-market-data";

export type SearchUpstoxInstrumentsResult =
  | { ok: true; instruments: UpstoxInstrument[] }
  | { ok: false; error: string };

export type LoadUpstoxReplayCandlesResult =
  | { ok: true; candles: ReplayCandle[]; source: "Upstox"; intervalMinutes: 1 }
  | { ok: false; error: string };

const WINDOW_MS = 60_000;
const SEARCH_REQUESTS_PER_WINDOW = 20;
const CANDLE_REQUESTS_PER_WINDOW = 8;
const searchRequestsByUser = new Map<string, number[]>();
const candleRequestsByUser = new Map<string, number[]>();

function consumeRequest(store: Map<string, number[]>, userId: string, limit: number): void {
  const now = Date.now();
  const recent = (store.get(userId) ?? []).filter((timestamp) => now - timestamp < WINDOW_MS);
  if (recent.length >= limit) throw new UpstoxMarketDataValidationError("Market-data requests are temporarily limited. Wait a minute before trying again.");
  store.set(userId, [...recent, now]);
}

export async function searchUpstoxReplayInstruments(queryInput: string): Promise<SearchUpstoxInstrumentsResult> {
  try {
    const user = await requireUser();
    const query = validateUpstoxInstrumentQuery(queryInput);
    consumeRequest(searchRequestsByUser, user.id, SEARCH_REQUESTS_PER_WINDOW);
    return { ok: true, instruments: await searchUpstoxInstruments(query) };
  } catch (error) {
    if (error instanceof AuthError || error instanceof UpstoxMarketDataValidationError || error instanceof UpstoxMarketDataProviderError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "TradeLens could not search the Upstox instrument catalog." };
  }
}

export async function loadUpstoxReplayCandles(
  input: UpstoxReplayRequestInput,
): Promise<LoadUpstoxReplayCandlesResult> {
  try {
    const user = await requireUser();
    const request = validateUpstoxReplayRequest(input);
    consumeRequest(candleRequestsByUser, user.id, CANDLE_REQUESTS_PER_WINDOW);
    const candles = await fetchUpstoxHistoricalCandles(request);
    if (candles.length === 0) {
      return { ok: false, error: "Upstox returned no candles for that session. Check whether the date was a trading day and the instrument was active." };
    }
    return { ok: true, candles, source: "Upstox", intervalMinutes: 1 };
  } catch (error) {
    if (error instanceof AuthError || error instanceof UpstoxMarketDataValidationError || error instanceof UpstoxMarketDataProviderError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "TradeLens could not load that Upstox replay dataset." };
  }
}
