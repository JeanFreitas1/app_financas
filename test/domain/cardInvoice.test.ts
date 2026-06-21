import { describe, it, expect } from "vitest";
import {
  invoiceMonthForPurchase,
  closingDateFor,
  dueDateFor,
  summarizeCard,
  type InvoiceLite,
} from "../../lib/domain/cardInvoice";
import { noonSP } from "../../lib/domain/recurrence";

const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("invoiceMonthForPurchase", () => {
  it("compra até o fechamento cai na fatura do mês", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 6, 15), 20)).toBe("2026-06");
    expect(invoiceMonthForPurchase(noonSP(2026, 6, 20), 20)).toBe("2026-06");
  });
  it("compra depois do fechamento cai na fatura do mês seguinte", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 6, 25), 20)).toBe("2026-07");
  });
  it("vira o ano", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 12, 25), 20)).toBe("2027-01");
  });
  it("clampa closingDay 31 em mês curto (fev)", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 2, 28), 31)).toBe("2026-02");
  });
});

describe("closingDateFor / dueDateFor", () => {
  it("closingDate no dia de fechamento (clamp em mês curto)", () => {
    expect(iso(closingDateFor("2026-06", 20))).toBe("2026-06-20");
    expect(iso(closingDateFor("2026-02", 31))).toBe("2026-02-28");
  });
  it("dueDay <= closingDay → vence no mês seguinte ao fechamento", () => {
    expect(iso(dueDateFor("2026-06", 20, 5))).toBe("2026-07-05");
  });
  it("dueDay > closingDay → vence no mesmo mês do fechamento", () => {
    expect(iso(dueDateFor("2026-06", 5, 15))).toBe("2026-06-15");
  });
});

describe("summarizeCard", () => {
  it("devido = ciclo atual + atrasadas não pagas; futuras só em usado", () => {
    const invs: InvoiceLite[] = [
      { month: "2026-04", status: "PAID", totalCents: 9999 },
      { month: "2026-05", status: "CLOSED", totalCents: 10000 },
      { month: "2026-06", status: "OPEN", totalCents: 5000 },
      { month: "2026-07", status: "OPEN", totalCents: 5000 },
    ];
    const r = summarizeCard(invs, "2026-06");
    expect(r.dueCents).toBe(15000); // mai (closed) + jun (open), pula abr (paid) e jul (futura)
    expect(r.currentInvoiceCents).toBe(5000); // só jun
    expect(r.usedCents).toBe(20000); // tudo != PAID (mai+jun+jul)
  });
});
