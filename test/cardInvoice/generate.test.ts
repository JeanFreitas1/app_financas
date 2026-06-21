import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { ensureInvoiceForPurchaseWith, matureCardInvoices } from "../../lib/cardInvoice/generate";
import { noonSP } from "../../lib/domain/recurrence";
import { todayInSP } from "../../lib/validation/_shared";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function makeCard() {
  return withWorkspace(WS_A, (db) =>
    db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
  );
}

describe("ensureInvoiceForPurchaseWith", () => {
  it("cria a fatura uma vez e é idempotente no mesmo mês", async () => {
    const card = await makeCard();
    const id1 = await withWorkspace(WS_A, (db) =>
      ensureInvoiceForPurchaseWith(db, WS_A, { id: card.id, closingDay: 20, dueDay: 5 }, noonSP(2026, 6, 10)));
    const id2 = await withWorkspace(WS_A, (db) =>
      ensureInvoiceForPurchaseWith(db, WS_A, { id: card.id, closingDay: 20, dueDay: 5 }, noonSP(2026, 6, 15)));
    expect(id1).toBe(id2);
    const count = await withWorkspace(WS_A, (db) => db.cardInvoice.count({ where: { accountId: card.id } }));
    expect(count).toBe(1);
    const inv = await withWorkspace(WS_A, (db) => db.cardInvoice.findUnique({ where: { id: id1 } }));
    expect(inv?.month).toBe("2026-06");
    expect(inv?.status).toBe("OPEN");
  });
});

describe("matureCardInvoices", () => {
  it("fecha fatura OPEN vencida (closingDate <= hoje), nunca toca PAID", async () => {
    const card = await makeCard();
    const past = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() - 5 * 86_400_000);
    const future = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() + 5 * 86_400_000);
    const ids = await withWorkspace(WS_A, async (db) => {
      const closed = await db.cardInvoice.create({ data: { accountId: card.id, month: "2026-01", closingDate: past, dueDate: past, status: "OPEN" } });
      const open = await db.cardInvoice.create({ data: { accountId: card.id, month: "2026-02", closingDate: future, dueDate: future, status: "OPEN" } });
      const paid = await db.cardInvoice.create({ data: { accountId: card.id, month: "2026-03", closingDate: past, dueDate: past, status: "PAID" } });
      return { closed: closed.id, open: open.id, paid: paid.id };
    });
    await matureCardInvoices(WS_A);
    const after = await withWorkspace(WS_A, (db) => db.cardInvoice.findMany({ where: { accountId: card.id } }));
    const byId = new Map(after.map((i) => [i.id, i.status]));
    expect(byId.get(ids.closed)).toBe("CLOSED");
    expect(byId.get(ids.open)).toBe("OPEN");
    expect(byId.get(ids.paid)).toBe("PAID");
  });
});
