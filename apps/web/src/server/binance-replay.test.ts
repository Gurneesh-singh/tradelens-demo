import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { loadBinanceReplayHour } from "./binance-replay";

describe("bundled BTC replay loader", () => {
  it("checks the supplied archive and returns only the selected hour", async () => {
    const first = await loadBinanceReplayHour(0);
    const last = await loadBinanceReplayHour(23);
    expect(first).toHaveLength(3_600);
    expect(last).toHaveLength(3_600);
    expect(first[0].timestampUtc).toBe("2026-11-30T00:00:00.000Z");
    expect(first.at(-1)?.timestampUtc).toBe("2026-11-30T00:59:59.000Z");
    expect(last[0].timestampUtc).toBe("2026-11-30T23:00:00.000Z");
    expect(last.at(-1)?.timestampUtc).toBe("2026-11-30T23:59:59.000Z");
  });

  it("rejects hours outside the supplied day", async () => {
    await expect(loadBinanceReplayHour(24)).rejects.toThrow(/UTC hour/);
  });
});
