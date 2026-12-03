import { describe, expect, it } from "vitest";
import {
  parseUpstoxHistoricalResponse,
  parseUpstoxInstrumentSearchResponse,
  validateUpstoxInstrumentQuery,
  validateUpstoxReplayRequest,
} from "./upstox-market-data";

describe("Upstox market-data contract", () => {
  it("validates a bounded one-day historical request", () => {
    expect(validateUpstoxReplayRequest({ instrumentKey: "NSE_EQ|INE002A01018", sessionDate: "2026-11-24" })).toEqual({
      instrumentKey: "NSE_EQ|INE002A01018", fromDate: "2026-11-24", toDate: "2026-11-24",
    });
  });

  it("rejects untrusted keys and unsupported dates", () => {
    expect(() => validateUpstoxReplayRequest({ instrumentKey: "https://bad.example", sessionDate: "2026-11-24" })).toThrow(/valid instrument/i);
    expect(() => validateUpstoxReplayRequest({ instrumentKey: "NSE_EQ|INE002A01018", sessionDate: "2021-12-31" })).toThrow(/January 2022/i);
  });

  it("normalizes and validates an instrument query", () => {
    expect(validateUpstoxInstrumentQuery("  Reliance   Industries ")).toBe("Reliance Industries");
    expect(() => validateUpstoxInstrumentQuery("R")).toThrow(/2 to 50/i);
    expect(() => validateUpstoxInstrumentQuery("RELIANCE/../../")).toThrow(/letters/i);
  });

  it("parses bounded instrument search results", () => {
    expect(parseUpstoxInstrumentSearchResponse({ data: [{
      instrument_key: "NSE_EQ|INE002A01018", name: "Reliance Industries Limited", trading_symbol: "RELIANCE",
      segment: "NSE_EQ", exchange: "NSE", instrument_type: "EQ",
    }] })).toEqual([expect.objectContaining({ instrumentKey: "NSE_EQ|INE002A01018", tradingSymbol: "RELIANCE", expiry: null })]);
  });

  it("sorts reverse chronological candles and converts prices to paise", () => {
    const candles = parseUpstoxHistoricalResponse({ data: { candles: [
      ["2026-11-24T09:16:00+05:30", 1501.25, 1502, 1500.5, 1501.75, 1200, 55],
      ["2026-11-24T09:15:00+05:30", 1500, 1501.5, 1499.75, 1501.25, 1000, 50],
    ] } });
    expect(candles[0]).toEqual({
      timestampUtc: "2026-11-24T03:45:00.000Z", openPaise: 150000, highPaise: 150150,
      lowPaise: 149975, closePaise: 150125, volume: 1000, openInterest: 50,
    });
  });

  it("rejects duplicate or inconsistent candles", () => {
    expect(() => parseUpstoxHistoricalResponse({ data: { candles: [
      ["2026-11-24T09:15:00+05:30", 100, 101, 99, 100, 10, 0],
      ["2026-11-24T09:15:00+05:30", 100, 101, 99, 100, 10, 0],
    ] } })).toThrow(/duplicate/i);
    expect(() => parseUpstoxHistoricalResponse({ data: { candles: [
      ["2026-11-24T09:15:00+05:30", 100, 99, 98, 100, 10, 0],
    ] } })).toThrow(/inconsistent/i);
  });
});
