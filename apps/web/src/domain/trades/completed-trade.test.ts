import { describe, expect, it } from "vitest";
import { TradeValidationError, parsePaise, validateCompletedTrade, type CompletedTradeInput } from "./completed-trade";

const validInput: CompletedTradeInput = {
  account: "actual",
  instrument: "stock",
  symbol: " reliance ",
  underlying: "",
  expiry: "",
  strike: "",
  lotSize: "",
  optionType: "CE",
  direction: "long",
  quantity: "4",
  entryPrice: "100",
  exitPrice: "120.25",
  charges: "2.75",
  entryTime: "2026-10-24T10:15",
  exitTime: "2026-10-24T11:05",
  reason: "Planned breakout",
  reflection: "Followed the exit",
};

describe("completed trade validation", () => {
  it("converts decimal rupees to exact integer paise", () => {
    expect(parsePaise("120.25")).toBe(12_025);
    expect(parsePaise("0.5")).toBe(50);
    expect(parsePaise("1.999")).toBeNull();
  });

  it("normalizes an India-local stock trade and converts timestamps to UTC", () => {
    const trade = validateCompletedTrade(validInput);
    expect(trade).toMatchObject({ symbol: "RELIANCE", quantity: 4, entryPricePaise: 10_000, exitPricePaise: 12_025, chargesPaise: 275 });
    expect(trade.entryAtUtc).toBe("2026-10-24T04:45:00.000Z");
  });

  it("requires explicit charges instead of treating a missing value as zero", () => {
    try {
      validateCompletedTrade({ ...validInput, charges: "" });
      throw new Error("Expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(TradeValidationError);
      expect((error as TradeValidationError).fieldErrors.charges).toMatch(/enter 0/i);
    }
  });

  it("rejects an exit before the entry and incomplete option metadata", () => {
    try {
      validateCompletedTrade({ ...validInput, instrument: "option", underlying: "", expiry: "2026-02-30", strike: "", lotSize: "", exitTime: "2026-10-24T09:15" });
      throw new Error("Expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(TradeValidationError);
      expect((error as TradeValidationError).fieldErrors).toMatchObject({ underlying: expect.any(String), expiry: expect.any(String), strike: expect.any(String), lotSize: expect.any(String), exitTime: expect.any(String) });
    }
  });
});
