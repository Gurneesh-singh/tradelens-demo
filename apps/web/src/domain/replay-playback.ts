export const REPLAY_SPEEDS = [1, 4] as const;
export type ReplaySpeed = typeof REPLAY_SPEEDS[number];

export function initialReplayCursor(totalCandles: number): number {
  return totalCandles > 0 ? 0 : -1;
}

export function advanceReplayCursor(cursor: number, totalCandles: number, steps = 1): number {
  if (!Number.isSafeInteger(totalCandles) || totalCandles <= 0) return -1;
  if (!Number.isSafeInteger(steps) || steps <= 0) throw new Error("Replay steps must be a positive integer.");
  return Math.min(Math.max(cursor, 0) + steps, totalCandles - 1);
}

export function isReplayComplete(cursor: number, totalCandles: number): boolean {
  return totalCandles > 0 && cursor >= totalCandles - 1;
}

export function visibleReplayItems<T>(items: readonly T[], cursor: number): T[] {
  if (cursor < 0 || items.length === 0) return [];
  return items.slice(0, Math.min(cursor + 1, items.length));
}
