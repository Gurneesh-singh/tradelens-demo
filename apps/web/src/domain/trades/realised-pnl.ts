export type PositionDirection = "long" | "short";
export type RealisedPnlInput = { direction: PositionDirection; quantity: number; entryPricePaise: number; exitPricePaise: number; allocatedChargesPaise?: number };
export type RealisedPnl = { grossPaise: number; netPaise: number };

function requireSafeInteger(value: number, name: string, minimum: number) {
  if (!Number.isSafeInteger(value) || value < minimum) throw new RangeError(`${name} must be a safe integer greater than or equal to ${minimum}`);
}

export function calculateRealisedPnl({ direction, quantity, entryPricePaise, exitPricePaise, allocatedChargesPaise = 0 }: RealisedPnlInput): RealisedPnl {
  requireSafeInteger(quantity, "quantity", 1);
  requireSafeInteger(entryPricePaise, "entryPricePaise", 0);
  requireSafeInteger(exitPricePaise, "exitPricePaise", 0);
  requireSafeInteger(allocatedChargesPaise, "allocatedChargesPaise", 0);
  const unitPnlPaise = direction === "long" ? exitPricePaise - entryPricePaise : entryPricePaise - exitPricePaise;
  const grossPaise = unitPnlPaise * quantity;
  if (!Number.isSafeInteger(grossPaise)) throw new RangeError("gross realised P&L exceeds the supported safe integer range");
  return { grossPaise, netPaise: grossPaise - allocatedChargesPaise };
}

export function formatInrFromPaise(valuePaise: number): string {
  requireSafeInteger(valuePaise, "valuePaise", Number.MIN_SAFE_INTEGER);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valuePaise / 100);
}

