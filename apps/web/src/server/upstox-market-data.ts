import "server-only";

import {
  parseUpstoxHistoricalResponse,
  parseUpstoxInstrumentSearchResponse,
  type ReplayCandle,
  type UpstoxHistoricalRequest,
  type UpstoxInstrument,
  UpstoxMarketDataValidationError,
} from "@/domain/upstox-market-data";

const UPSTOX_API_BASE = "https://api.upstox.com";
const REQUEST_TIMEOUT_MS = 20_000;

export class UpstoxMarketDataProviderError extends Error {}

function analyticsToken(): string {
  const token = process.env.UPSTOX_ANALYTICS_TOKEN?.trim() ?? "";
  if (!token) throw new UpstoxMarketDataProviderError("Upstox is not configured. Add UPSTOX_ANALYTICS_TOKEN to .env.local, then restart TradeLens.");
  return token;
}

async function upstoxGet(url: URL): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", Authorization: `Bearer ${analyticsToken()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new UpstoxMarketDataProviderError("TradeLens could not reach Upstox. Check the network and try again.");
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new UpstoxMarketDataProviderError("Upstox rejected the Analytics Token. Generate a valid read-only token and restart TradeLens.");
    if (response.status === 429) throw new UpstoxMarketDataProviderError("Upstox rate-limited this request. Wait briefly before trying again.");
    throw new UpstoxMarketDataProviderError(`Upstox rejected the market-data request with status ${response.status}.`);
  }
  try {
    return await response.json();
  } catch {
    throw new UpstoxMarketDataProviderError("Upstox returned a response that was not valid JSON.");
  }
}

export async function searchUpstoxInstruments(query: string): Promise<UpstoxInstrument[]> {
  const url = new URL("/v2/instruments/search", UPSTOX_API_BASE);
  url.searchParams.set("query", query);
  url.searchParams.set("page_number", "1");
  url.searchParams.set("records", "20");
  try {
    return parseUpstoxInstrumentSearchResponse(await upstoxGet(url));
  } catch (error) {
    if (error instanceof UpstoxMarketDataProviderError) throw error;
    if (error instanceof UpstoxMarketDataValidationError) throw new UpstoxMarketDataProviderError(error.message);
    throw new UpstoxMarketDataProviderError("TradeLens could not interpret the Upstox instrument response.");
  }
}

export async function fetchUpstoxHistoricalCandles(request: UpstoxHistoricalRequest): Promise<ReplayCandle[]> {
  const path = `/v3/historical-candle/${encodeURIComponent(request.instrumentKey)}/minutes/1/${request.toDate}/${request.fromDate}`;
  try {
    return parseUpstoxHistoricalResponse(await upstoxGet(new URL(path, UPSTOX_API_BASE)));
  } catch (error) {
    if (error instanceof UpstoxMarketDataProviderError) throw error;
    if (error instanceof UpstoxMarketDataValidationError) throw new UpstoxMarketDataProviderError(error.message);
    throw new UpstoxMarketDataProviderError("TradeLens could not interpret the Upstox candle response.");
  }
}
