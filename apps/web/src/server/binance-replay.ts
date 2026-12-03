import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import {
  BINANCE_REPLAY_DATE,
  BINANCE_REPLAY_SECONDS,
  BINANCE_REPLAY_SYMBOL,
  BinanceReplayDataError,
  parseBinanceDay,
  selectBinanceHour,
  type BinanceReplayCandle,
} from "../domain/binance-replay";

const ARCHIVE_NAME = `${BINANCE_REPLAY_SYMBOL}-1s-${BINANCE_REPLAY_DATE}.zip`;
const CSV_NAME = `${BINANCE_REPLAY_SYMBOL}-1s-${BINANCE_REPLAY_DATE}.csv`;
const ARCHIVE_SHA256 = "e4a6ee22c38aef0d871363d58232ff3a9d232350b2da54fabb2b8d32b686b7bd";
const CSV_BYTES = 12_643_944;
let cachedDay: BinanceReplayCandle[] | null = null;

export async function loadBinanceReplayHour(hourUtc: number): Promise<BinanceReplayCandle[]> {
  if (!Number.isInteger(hourUtc) || hourUtc < 0 || hourUtc > 23) throw new BinanceReplayDataError("Choose a UTC hour from 00 to 23.");
  if (!cachedDay) {
    const archivePath = path.join(process.cwd(), "data", "replay", ARCHIVE_NAME);
    let zip: Buffer;
    try {
      zip = await readFile(archivePath);
    } catch {
      throw new BinanceReplayDataError("The bundled BTC replay archive is missing. Restore the one-day archive before testing.");
    }
    if (zip.length > 3_000_000 || createHash("sha256").update(zip).digest("hex") !== ARCHIVE_SHA256) {
      throw new BinanceReplayDataError("The BTC replay archive failed its integrity check.");
    }
    // This fixed, hash-pinned Binance archive contains one deflated CSV entry.
    if (zip.readUInt32LE(0) !== 0x04034b50 || zip.readUInt16LE(6) !== 0 || zip.readUInt16LE(8) !== 8 || zip.readUInt32LE(22) !== CSV_BYTES) {
      throw new BinanceReplayDataError("The BTC replay archive has an unsupported ZIP format.");
    }
    const compressedSize = zip.readUInt32LE(18);
    const filenameLength = zip.readUInt16LE(26);
    const dataStart = 30 + filenameLength + zip.readUInt16LE(28);
    if (zip.subarray(30, 30 + filenameLength).toString("utf8") !== CSV_NAME || dataStart + compressedSize > zip.length) {
      throw new BinanceReplayDataError("The BTC replay archive contains an unexpected file.");
    }
    let csv: Buffer;
    try {
      csv = inflateRawSync(zip.subarray(dataStart, dataStart + compressedSize), { maxOutputLength: CSV_BYTES });
    } catch {
      throw new BinanceReplayDataError("The BTC replay archive could not be decompressed.");
    }
    if (csv.length !== CSV_BYTES) throw new BinanceReplayDataError("The BTC replay CSV has an unexpected size.");
    cachedDay = parseBinanceDay(csv.toString("utf8"));
    if (cachedDay.length !== BINANCE_REPLAY_SECONDS) throw new BinanceReplayDataError("The BTC replay day is incomplete.");
  }
  return selectBinanceHour(cachedDay, hourUtc);
}
