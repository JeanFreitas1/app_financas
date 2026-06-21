import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { createTransaction } from "../../lib/actions/transactions";
import { payCardInvoice } from "../../lib/actions/cardInvoices";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("payCardInvoice", () => {
  it("marca fatura PAID e cria par TRANSFER (OUT ativo / IN cartão)", async () => {
    const { card, checking } = await withWorkspace(WS_A, async (db) => ({
      card: await db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
      checking: await db.account.create({ data: { name: "Corrente", type: "CHECKING", openingBalanceCents: 100000 } }),
    }));
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 30000, date: "2026-06-10" });
    const tx = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { accountId: card.id } }));
    const invoiceId = tx!.cardInvoiceId!;

    const res = await payCardInvoice({ invoiceId, fromAccountId: checking.id });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.paidCents).toBe(30000);

    const inv = await withWorkspace(WS_A, (db) => db.cardInvoice.findUnique({ where: { id: invoiceId } }));
    expect(inv?.status).toBe("PAID");

    const legs = await withWorkspace(WS_A, (db) => db.transaction.findMany({ where: { type: "TRANSFER" } }));
    expect(legs).toHaveLength(2);
    const out = legs.find((l) => l.accountId === checking.id);
    const inLeg = legs.find((l) => l.accountId === card.id);
    expect(out?.transferDirection).toBe("OUT");
    expect(inLeg?.transferDirection).toBe("IN");
    expect(out?.amountCents).toBe(30000);
  });

  it("recusa pagar fatura já paga", async () => {
    const { card, checking } = await withWorkspace(WS_A, async (db) => ({
      card: await db.account.create({ data: { name: "C", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
      checking: await db.account.create({ data: { name: "Cc", type: "CHECKING" } }),
    }));
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 1000, date: "2026-06-10" });
    const tx = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { accountId: card.id } }));
    const invoiceId = tx!.cardInvoiceId!;
    await payCardInvoice({ invoiceId, fromAccountId: checking.id });
    const again = await payCardInvoice({ invoiceId, fromAccountId: checking.id });
    expect(again.ok).toBe(false);
  });

  it("recusa pagar a partir de um cartão", async () => {
    const { card } = await withWorkspace(WS_A, async (db) => ({
      card: await db.account.create({ data: { name: "C", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
    }));
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 1000, date: "2026-06-10" });
    const tx = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { accountId: card.id } }));
    const res = await payCardInvoice({ invoiceId: tx!.cardInvoiceId!, fromAccountId: card.id });
    expect(res.ok).toBe(false);
  });
});
