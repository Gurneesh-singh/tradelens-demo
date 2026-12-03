import { readFileSync } from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BINANCE_REPLAY_SECONDS, formatUsdt, parseBinanceDay, parseBinanceRow, selectBinanceHour } from "./binance-replay";

const firstRow = "1795996800000000,60013.02000000,60013.02000000,60006.02000000,60006.02000000,0.23897000,1795996800999999,14340.34088090,130,0.00083000,49.80499660,0";

describe("supplied Binance BTCUSDT replay day", () => {
  it("keeps exact fixed-point USDT prices, BTC volume, and UTC time", () => {
    expect(parseBinanceRow(firstRow, 0)).toEqual({
      timestampUtc: "2026-11-30T00:00:00.000Z",
      openUnits: 6_001_302_000_000,
      highUnits: 6_001_302_000_000,
      lowUnits: 6_000_602_000_000,
      closeUnits: 6_000_602_000_000,
      volumeBtc: 0.23897,
    });
    expect(formatUsdt(6_001_302_000_000)).toBe("60,013.02 USDT");
  });

  it("rejects a repeated timestamp and inconsistent prices", () => {
    expect(() => parseBinanceRow(firstRow, 1)).toThrow(/missing, repeated, or misaligned/);
    expect(() => parseBinanceRow(firstRow.replace("60013.02000000,60013.02000000", "60013.02000000,60000.00000000"), 0)).toThrow(/inconsistent OHLC/);
  });

  it("validates the bundled complete day and selects only the requested UTC hour", () => {
    const archive = readFileSync(path.join(process.cwd(), "data", "replay", "BTCUSDT-1s-2026-11-30.zip"));
    const nameLength = archive.readUInt16LE(26);
    const start = 30 + nameLength + archive.readUInt16LE(28);
    const size = archive.readUInt32LE(18);
    const candles = parseBinanceDay(inflateRawSync(archive.subarray(start, start + size)).toString("utf8"));
    expect(candles).toHaveLength(BINANCE_REPLAY_SECONDS);
    expect(candles[0].timestampUtc).toBe("2026-11-30T00:00:00.000Z");
    expect(candles.at(-1)?.timestampUtc).toBe("2026-11-30T23:59:59.000Z");
    const hour = selectBinanceHour(candles, 23);
    expect(hour).toHaveLength(3_600);
    expect(hour[0].timestampUtc).toBe("2026-11-30T23:00:00.000Z");
    expect(() => selectBinanceHour(candles, 24)).toThrow(/UTC hour/);
  });
});
