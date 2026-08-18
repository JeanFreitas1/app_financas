import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { createTransaction } from "../../lib/actions/transactions";
import { getCardDerived, getUpcomingInvoices, getCardInvoices } from "../../lib/data/cardInvoices";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

// getUpcomingInvoices filtra por dueDate >= hoje (relógio real), e o fixture abaixo
// tem datas cravadas — sem congelar, o teste "expira" sozinho quando a última fatura
// vence. Relógio fixo antes dos vencimentos de 2026-07-05 e 2026-08-05.
// Os fake timers entram DEPOIS do seed: o seed faz I/O real no Postgres.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-06-15T12:00:00-03:00"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getCardInvoices / getUpcomingInvoices / getCardDerived", () => {
  it("agrega total por fatura e lista próximas/devido", async () => {
    const card = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5, creditLimitCents: 500000 } }));
    // 2 parcelas: jun + jul
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 20000, date: "2026-06-10", installments: 2 });

    const invoices = await getCardInvoices(WS_A, card.id);
    expect(invoices.map((i) => i.month).sort()).toEqual(["2026-06", "2026-07"]);
    expect(invoices.reduce((s, i) => s + i.totalCents, 0)).toBe(20000);

    const derived = await getCardDerived(WS_A);
    const d = derived.get(card.id);
    expect(d).toBeTruthy();
    expect(d!.creditUsedCents).toBe(20000); // ambas as parcelas usam limite

    const upcoming = await getUpcomingInvoices(WS_A);
    expect(upcoming.every((u) => u.totalCents > 0)).toBe(true);
    expect(upcoming.some((u) => u.cardName === "Nubank")).toBe(true);
  });

  it("isolamento: WS_A não vê faturas de WS_B", async () => {
    // cartão + compra em WS_B
    const cardB = await withWorkspace(WS_B, (db) =>
      db.account.create({ data: { name: "CartãoB", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }));
    await withWorkspace(WS_B, (db) =>
      db.cardInvoice.create({ data: { accountId: cardB.id, month: "2026-06", closingDate: new Date("2026-06-20T12:00:00-03:00"), dueDate: new Date("2026-07-05T12:00:00-03:00"), status: "OPEN" } }));

    // WS_A (default do mock) não enxerga nada
    const derivedA = await getCardDerived(WS_A);
    expect(derivedA.size).toBe(0);
    const upcomingA = await getUpcomingInvoices(WS_A);
    expect(upcomingA).toHaveLength(0);
  });
});
