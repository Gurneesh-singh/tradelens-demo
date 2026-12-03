export const BINANCE_REPLAY_DATE = "2026-11-30";
export const BINANCE_REPLAY_SYMBOL = "BTCUSDT";
export const BINANCE_REPLAY_SECONDS = 86_400;
export const BINANCE_REPLAY_SCALE = 100_000_000;

export type BinanceReplayCandle = {
  timestampUtc: string;
  openUnits: number;
  highUnits: number;
  lowUnits: number;
  closeUnits: number;
  volumeBtc: number;
};

export class BinanceReplayDataError extends Error {}

export function formatUsdt(units: number): string {
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(units / BINANCE_REPLAY_SCALE)} USDT`;
}

function parsePrice(value: string): number {
  if (!/^\d+\.\d{8}$/.test(value)) throw new BinanceReplayDataError("BTC archive contains an invalid price.");
  const [whole, fractional] = value.split(".");
  const units = Number(whole) * BINANCE_REPLAY_SCALE + Number(fractional);
  if (!Number.isSafeInteger(units) || units <= 0) throw new BinanceReplayDataError("BTC archive contains an unsupported price.");
  return units;
}

export function parseBinanceRow(line: string, index: number): BinanceReplayCandle {
  if (!Number.isInteger(index) || index < 0 || index >= BINANCE_REPLAY_SECONDS) throw new BinanceReplayDataError("BTC archive contains a second outside the selected day.");
  const startMs = Date.parse(`${BINANCE_REPLAY_DATE}T00:00:00.000Z`);
  const cells = line.replace(/\r$/, "").split(",");
  if (cells.length !== 12) throw new BinanceReplayDataError("BTC archive contains an incomplete candle row.");
  const expectedOpenUs = (startMs + index * 1_000) * 1_000;
  if (cells[0] !== String(expectedOpenUs) || cells[6] !== String(expectedOpenUs + 999_999)) {
    throw new BinanceReplayDataError("BTC archive contains a missing, repeated, or misaligned second.");
  }
  const openUnits = parsePrice(cells[1]);
  const highUnits = parsePrice(cells[2]);
  const lowUnits = parsePrice(cells[3]);
  const closeUnits = parsePrice(cells[4]);
  if (highUnits < Math.max(openUnits, closeUnits) || lowUnits > Math.min(openUnits, closeUnits) || lowUnits > highUnits) {
    throw new BinanceReplayDataError("BTC archive contains an inconsistent OHLC candle.");
  }
  if (!/^\d+\.\d{8}$/.test(cells[5]) || !/^\d+$/.test(cells[8])) throw new BinanceReplayDataError("BTC archive contains an invalid BTC volume or trade count.");
  const volumeBtc = Number(cells[5]);
  if (!Number.isFinite(volumeBtc) || volumeBtc < 0) throw new BinanceReplayDataError("BTC archive contains an invalid BTC volume.");
  return { timestampUtc: new Date(startMs + index * 1_000).toISOString(), openUnits, highUnits, lowUnits, closeUnits, volumeBtc };
}

export function parseBinanceDay(csv: string): BinanceReplayCandle[] {
  const rows = csv.trimEnd().split("\n");
  if (rows.length !== BINANCE_REPLAY_SECONDS) throw new BinanceReplayDataError("BTC archive does not contain one complete UTC day of second candles.");
  return rows.map(parseBinanceRow);
}

export function selectBinanceHour(candles: readonly BinanceReplayCandle[], hourUtc: number): BinanceReplayCandle[] {
  if (!Number.isInteger(hourUtc) || hourUtc < 0 || hourUtc > 23) throw new BinanceReplayDataError("Choose a UTC hour from 00 to 23.");
  const selected = candles.slice(hourUtc * 3_600, (hourUtc + 1) * 3_600);
  if (selected.length !== 3_600) throw new BinanceReplayDataError("The selected BTC hour is incomplete.");
  return selected;
}
