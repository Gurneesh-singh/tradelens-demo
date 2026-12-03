import { describe, expect, it } from "vitest";
import {
  advanceReplayCursor,
  initialReplayCursor,
  isReplayComplete,
  visibleReplayItems,
} from "./replay-playback";

describe("deterministic Replay playback", () => {
  it("starts at the first candle without exposing later candles", () => {
    const candles = ["09:15", "09:16", "09:17"];
    const cursor = initialReplayCursor(candles.length);
    expect(cursor).toBe(0);
    expect(visibleReplayItems(candles, cursor)).toEqual(["09:15"]);
  });

  it("advances by bounded deterministic steps", () => {
    expect(advanceReplayCursor(0, 10)).toBe(1);
    expect(advanceReplayCursor(1, 10, 4)).toBe(5);
    expect(advanceReplayCursor(8, 10, 4)).toBe(9);
  });

  it("reports completion only at the final candle", () => {
    expect(isReplayComplete(8, 10)).toBe(false);
    expect(isReplayComplete(9, 10)).toBe(true);
  });

  it("handles empty data without inventing a cursor", () => {
    expect(initialReplayCursor(0)).toBe(-1);
    expect(advanceReplayCursor(-1, 0)).toBe(-1);
    expect(visibleReplayItems([], -1)).toEqual([]);
  });
});
