import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant

import { createTransaction } from "../../lib/actions/transactions";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

async function makeCard(ws: string) {
  return withWorkspace(ws, (db) =>
    db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
  );
}

describe("createTransaction — compra simples no cartão", () => {
  it("cria 1 transação CLEARED ligada à fatura do mês", async () => {
    const card = await makeCard(WS_A);
    const res = await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 10000, date: "2026-06-10" });
    expect(res.ok).toBe(true);
    const txs = await withWorkspace(WS_A, (db) => db.transaction.findMany({ where: { accountId: card.id } }));
    expect(txs).toHaveLength(1);
    expect(txs[0].status).toBe("CLEARED");
    expect(txs[0].cardInvoiceId).not.toBeNull();
    const inv = await withWorkspace(WS_A, (db) => db.cardInvoice.findUnique({ where: { id: txs[0].cardInvoiceId! } }));
    expect(inv?.month).toBe("2026-06");
  });
});

describe("createTransaction — compra parcelada no cartão", () => {
  it("cria N parcelas em faturas consecutivas, mesmo grupo, soma == total", async () => {
    const card = await makeCard(WS_A);
    const res = await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 1000, date: "2026-06-10", installments: 3 });
    expect(res.ok).toBe(true);
    const txs = await withWorkspace(WS_A, (db) =>
      db.transaction.findMany({ where: { accountId: card.id }, orderBy: { installmentSeq: "asc" }, include: { cardInvoice: true } }));
    expect(txs).toHaveLength(3);
    expect(txs.reduce((s, t) => s + t.amountCents, 0)).toBe(1000);
    expect(txs[0].amountCents).toBe(334); // resto na 1ª
    const groupIds = new Set(txs.map((t) => t.installmentGroupId));
    expect(groupIds.size).toBe(1);
    expect([...groupIds][0]).not.toBeNull();
    expect(txs.map((t) => t.cardInvoice?.month)).toEqual(["2026-06", "2026-07", "2026-08"]);
    expect(txs.map((t) => t.installmentSeq)).toEqual([1, 2, 3]);
    expect(txs.every((t) => t.installmentTotal === 3)).toBe(true);
  });
});

describe("createTransaction — cartão de outro espaço", () => {
  it("rejeita compra em cartão de WS_B com ok:false", async () => {
    const cardB = await makeCard(WS_B);
    const res = await createTransaction({ accountId: cardB.id, type: "EXPENSE", amountCents: 100, date: "2026-06-10" });
    expect(res.ok).toBe(false);
  });
});
