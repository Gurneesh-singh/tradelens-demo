"use server";

import { AuthError, requireUser } from "@/auth";
import { BinanceReplayDataError, type BinanceReplayCandle } from "@/domain/binance-replay";
import { loadBinanceReplayHour } from "@/server/binance-replay";

export type LoadBinanceReplayResult =
  | { ok: true; candles: BinanceReplayCandle[] }
  | { ok: false; error: string };

const requestTimesByUser = new Map<string, number[]>();

export async function loadBinanceReplayCandles(hourUtc: number): Promise<LoadBinanceReplayResult> {
  try {
    const user = await requireUser();
    if (!Number.isInteger(hourUtc) || hourUtc < 0 || hourUtc > 23) throw new BinanceReplayDataError("Choose a UTC hour from 00 to 23.");
    const now = Date.now();
    const recent = (requestTimesByUser.get(user.id) ?? []).filter((time) => now - time < 60_000);
    if (recent.length >= 12) throw new BinanceReplayDataError("Too many BTC replay requests. Wait a minute and try again.");
    requestTimesByUser.set(user.id, [...recent, now]);
    return { ok: true, candles: await loadBinanceReplayHour(hourUtc) };
  } catch (error) {
    if (error instanceof AuthError || error instanceof BinanceReplayDataError) return { ok: false, error: error.message };
    return { ok: false, error: "TradeLens could not load the BTC replay hour." };
  }
}
