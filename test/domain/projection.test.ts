import { describe, it, expect } from "vitest";
import { monthKeyOf, nextMonthKeys, monthlyProjection } from "../../lib/domain/projection";
import { signedAmountCents } from "../../lib/domain/balance";
import { noonSP } from "../../lib/domain/recurrence";

describe("signedAmountCents", () => {
  it("aplica o sinal por tipo/direção", () => {
    expect(signedAmountCents({ type: "INCOME", transferDirection: null, amountCents: 100 })).toBe(100);
    expect(signedAmountCents({ type: "EXPENSE", transferDirection: null, amountCents: 100 })).toBe(-100);
    expect(signedAmountCents({ type: "TRANSFER", transferDirection: "IN", amountCents: 100 })).toBe(100);
    expect(signedAmountCents({ type: "TRANSFER", transferDirection: "OUT", amountCents: 100 })).toBe(-100);
    expect(signedAmountCents({ type: "TRANSFER", transferDirection: null, amountCents: 100 })).toBe(0);
  });
});

describe("monthKeyOf / nextMonthKeys", () => {
  it("monthKeyOf usa a data SP", () => {
    expect(monthKeyOf(noonSP(2026, 6, 21))).toBe("2026-06");
  });
  it("nextMonthKeys gera N meses a partir de hoje (inclui o atual)", () => {
    expect(nextMonthKeys("2026-11-15", 3)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
});

describe("monthlyProjection", () => {
  it("acumula deltas PENDING até o fim de cada mês sobre o consolidado", () => {
    const deltas = [
      { date: noonSP(2026, 6, 10), deltaCents: -1200 },
      { date: noonSP(2026, 7, 5), deltaCents: 5000 },
    ];
    const pts = monthlyProjection(1000, deltas, ["2026-06", "2026-07", "2026-08"]);
    expect(pts).toEqual([
      { month: "2026-06", balanceCents: -200 },  // 1000 - 1200
      { month: "2026-07", balanceCents: 4800 },  // -200 + 5000
      { month: "2026-08", balanceCents: 4800 },  // sem novos deltas
    ]);
  });
});
