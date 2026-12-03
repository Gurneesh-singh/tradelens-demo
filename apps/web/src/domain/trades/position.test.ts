import { describe, expect, it } from "vitest";
import { PositionValidationError, parsePaise, validatePosition, type PositionInput } from "./position";

const validOpen: PositionInput = {
  account: "actual", status: "open", instrument: "stock", symbol: " tcs ", underlying: "", expiry: "", strike: "", lotSize: "", optionType: "CE",
  direction: "long", quantity: "4", entryPrice: "100", exitPrice: "", charges: "2.75", entryTime: "2026-10-25T10:15", exitTime: "",
  reason: "Accepted fixture", reflection: "",
};

describe("position validation", () => {
  it("keeps monetary values as exact integer paise", () => {
    expect(parsePaise("120.25")).toBe(12_025);
    expect(parsePaise("1.999")).toBeNull();
  });

  it("accepts an open position without exit information", () => {
    expect(validatePosition(validOpen)).toMatchObject({ status: "open", symbol: "TCS", entryPricePaise: 10_000, exitPricePaise: null, exitAtUtc: null });
  });

  it("requires both exit fields for a closed position", () => {
    expect(() => validatePosition({ ...validOpen, status: "closed" })).toThrow(PositionValidationError);
    try { validatePosition({ ...validOpen, status: "closed" }); } catch (error) {
      expect((error as PositionValidationError).fieldErrors).toMatchObject({ exitPrice: expect.any(String), exitTime: expect.any(String) });
    }
  });

  it("rejects exit values while the position remains open", () => {
    expect(() => validatePosition({ ...validOpen, exitPrice: "120", exitTime: "2026-10-25T11:15" })).toThrow(PositionValidationError);
  });
});
