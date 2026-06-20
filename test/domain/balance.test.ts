import { describe, it, expect } from "vitest";
import { accountBalance, type BalanceTx } from "../../lib/domain/balance";

const tx = (p: Partial<BalanceTx>): BalanceTx => ({ type: "EXPENSE", transferDirection: null, amountCents: 0, status: "CLEARED", ...p });

describe("accountBalance", () => {
  it("opening + income - expense", () => {
    expect(accountBalance(10000, [tx({ type: "INCOME", amountCents: 5000 }), tx({ type: "EXPENSE", amountCents: 2000 })])).toBe(13000);
  });
  it("transfer OUT subtrai, IN soma", () => {
    expect(accountBalance(0, [tx({ type: "TRANSFER", transferDirection: "OUT", amountCents: 3000 })])).toBe(-3000);
    expect(accountBalance(0, [tx({ type: "TRANSFER", transferDirection: "IN", amountCents: 3000 })])).toBe(3000);
  });
  it("ignora PENDING", () => {
    expect(accountBalance(1000, [tx({ type: "INCOME", amountCents: 9999, status: "PENDING" })])).toBe(1000);
  });
  it("TRANSFER com transferDirection null é ignorado (nunca subtrai)", () => {
    expect(accountBalance(1000, [tx({ type: "TRANSFER", transferDirection: null, amountCents: 9999 })])).toBe(1000);
  });
});
