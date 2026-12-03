import { describe, expect, it } from "vitest";
import { calculateRealisedPnl, formatInrFromPaise } from "./realised-pnl";

describe("calculateRealisedPnl", () => {
  it("matches the PRD long-position acceptance fixture", () => expect(calculateRealisedPnl({ direction: "long", quantity: 4, entryPricePaise: 10_000, exitPricePaise: 12_000 })).toEqual({ grossPaise: 8_000, netPaise: 8_000 }));
  it("reverses the price difference for a short position", () => expect(calculateRealisedPnl({ direction: "short", quantity: 5, entryPricePaise: 25_000, exitPricePaise: 23_500 })).toEqual({ grossPaise: 7_500, netPaise: 7_500 }));
  it("subtracts only allocated charges from net P&L", () => expect(calculateRealisedPnl({ direction: "long", quantity: 4, entryPricePaise: 10_000, exitPricePaise: 12_000, allocatedChargesPaise: 275 })).toEqual({ grossPaise: 8_000, netPaise: 7_725 }));
  it("rejects fractional quantities", () => expect(() => calculateRealisedPnl({ direction: "long", quantity: 1.5, entryPricePaise: 10_000, exitPricePaise: 12_000 })).toThrow(/quantity/));
});

describe("formatInrFromPaise", () => { it("formats exact paise as INR", () => expect(formatInrFromPaise(8_000)).toBe("₹80.00")); });

