import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant — withWorkspace roda de verdade contra o DB

import {
  createTransaction,
  updateTransaction,
  deleteTransaction,
} from "../../lib/actions/transactions";
import { listTransactions } from "../../lib/data/transactions";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

describe("createTransaction", () => {
  it("cria lançamento em conta do espaço e seta status CLEARED e createdByUserId", async () => {
    // Setup: criar conta em WS_A via withWorkspace (RLS-scoped)
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta Teste", type: "CHECKING" } }),
    );

    const result = await createTransaction({
      accountId: account.id,
      type: "EXPENSE",
      amountCents: 500,
      date: "2025-01-15",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");
    if ("count" in result.data) throw new Error("Expected full transaction, got count");

    const tx = result.data;
    expect(tx.status).toBe("CLEARED");
    expect(tx.createdByUserId).toBe(USER_A);
    expect(tx.accountId).toBe(account.id);
    expect(tx.amountCents).toBe(500);
    expect(tx.categoryId).toBeNull();
  });
});

describe("createTransaction — categoria cross-tenant → erro", () => {
  it("rejeita categoria de outro espaço (WS_B) com ok:false", async () => {
    // Conta em WS_A
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta A", type: "CHECKING" } }),
    );

    // Categoria em WS_B (outro espaço)
    const catB = await withWorkspace(WS_B, (db) =>
      db.category.create({ data: { name: "Cat B", type: "EXPENSE" } }),
    );

    // Tenta criar lançamento em WS_A com categoria de WS_B
    const result = await createTransaction({
      accountId: account.id,
      type: "EXPENSE",
      amountCents: 100,
      date: "2025-06-01",
      categoryId: catB.id,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failure");
    expect(result.error.message).toMatch(/Categoria não pertence ao espaço/);
  });
});

describe("updateTransaction e deleteTransaction — linha com transferGroupId → erro", () => {
  it("rejeita update e delete de lançamento que é leg de transferência", async () => {
    // Criar conta em WS_A
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta Transfer", type: "CHECKING" } }),
    );

    // Inserir diretamente uma transaction com transferGroupId via withWorkspace
    const transferLeg = await withWorkspace(WS_A, (db) =>
      db.transaction.create({
        data: {
          accountId: account.id,
          type: "TRANSFER",
          transferDirection: "OUT",
          amountCents: 1000,
          date: new Date(),
          transferGroupId: "grp1",
          status: "CLEARED",
        },
      }),
    );

    // updateTransaction deve retornar ok:false
    const updateResult = await updateTransaction({
      id: transferLeg.id,
      amountCents: 2000,
    });
    expect(updateResult.ok).toBe(false);
    if (updateResult.ok) throw new Error("Expected failure on update");
    expect(updateResult.error.message).toMatch(/edição.*transferência|transferência/i);

    // deleteTransaction deve retornar ok:false
    const deleteResult = await deleteTransaction({ id: transferLeg.id });
    expect(deleteResult.ok).toBe(false);
    if (deleteResult.ok) throw new Error("Expected failure on delete");
    expect(deleteResult.error.message).toMatch(/exclusão.*transferência|transferência/i);
  });
});

describe("listTransactions — filtros", () => {
  it("filtra por accountId, categoryId e intervalo de datas", async () => {
    // Criar duas contas em WS_A
    const accA = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta Alpha", type: "CHECKING" } }),
    );
    const accB = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta Beta", type: "SAVINGS" } }),
    );

    // Criar categoria em WS_A
    const cat = await withWorkspace(WS_A, (db) =>
      db.category.create({ data: { name: "Alimentação", type: "EXPENSE" } }),
    );

    // Criar transações via withWorkspace (RLS-scoped)
    await withWorkspace(WS_A, (db) =>
      db.transaction.createMany({
        data: [
          // tx1: accA, cat, 2025-01-10
          { accountId: accA.id, categoryId: cat.id, type: "EXPENSE", amountCents: 100, date: new Date("2025-01-10T12:00:00Z"), status: "CLEARED" },
          // tx2: accA, no cat, 2025-02-15
          { accountId: accA.id, type: "INCOME", amountCents: 200, date: new Date("2025-02-15T12:00:00Z"), status: "CLEARED" },
          // tx3: accB, no cat, 2025-01-20
          { accountId: accB.id, type: "EXPENSE", amountCents: 300, date: new Date("2025-01-20T12:00:00Z"), status: "CLEARED" },
          // tx4: accB, cat, 2025-03-05
          { accountId: accB.id, categoryId: cat.id, type: "EXPENSE", amountCents: 400, date: new Date("2025-03-05T12:00:00Z"), status: "CLEARED" },
        ],
      }),
    );

    // Filtro por accountId → apenas accA (tx1, tx2)
    const byAccount = await listTransactions(WS_A, { accountId: accA.id });
    expect(byAccount).toHaveLength(2);
    expect(byAccount.every((t) => t.accountId === accA.id)).toBe(true);
    // ordenado date desc → tx2 (2025-02-15) antes de tx1 (2025-01-10)
    expect(byAccount[0].amountCents).toBe(200);
    expect(byAccount[1].amountCents).toBe(100);

    // Filtro por categoryId → apenas tx1 e tx4
    const byCat = await listTransactions(WS_A, { categoryId: cat.id });
    expect(byCat).toHaveLength(2);
    expect(byCat.every((t) => t.categoryId === cat.id)).toBe(true);

    // Filtro por período from/to: 2025-01-01 a 2025-01-31 → tx1 (10/01) e tx3 (20/01)
    const byDate = await listTransactions(WS_A, { from: "2025-01-01", to: "2025-01-31" });
    expect(byDate).toHaveLength(2);
    const dateAmounts = byDate.map((t) => t.amountCents).sort();
    expect(dateAmounts).toEqual([100, 300]);
  });
});

describe("createTransaction — data futura vira PENDING", () => {
  it("data > hoje (SP) → status PENDING; hoje → CLEARED", async () => {
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta Fut", type: "CHECKING" } }));

    // data futura SEGURA: hoje + ~400 dias (sempre válida, e < hoje+5 anos) — evita 29/02 inexistente
    const future = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
      .format(new Date(Date.now() + 400 * 86_400_000));

    const fut = await createTransaction({ accountId: account.id, type: "EXPENSE", amountCents: 1000, date: future });
    expect(fut.ok).toBe(true);
    if (!fut.ok) throw new Error("ok");
    if ("count" in fut.data) throw new Error("Expected full transaction, got count");
    expect(fut.data.status).toBe("PENDING");

    const now = await createTransaction({ accountId: account.id, type: "EXPENSE", amountCents: 1000, date: todayInSP() });
    if (!now.ok || "count" in now.data) throw new Error("Expected full transaction");
    expect(now.data.status).toBe("CLEARED");
  });
});

describe("deleteTransaction — guarda de ocorrência de recorrência (spec §5.4)", () => {
  it("recusa apagar PENDING vinda de regra (ressuscitaria na geração); permite avulso", async () => {
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta", type: "CHECKING" } }));

    const occ = await withWorkspace(WS_A, async (db) => {
      const rule = await db.recurringRule.create({
        data: { accountId: account.id, type: "EXPENSE", name: "R", amountCents: 100, frequency: "MONTHLY", dayOfMonth: 10, startDate: new Date() },
      });
      return db.transaction.create({
        data: { accountId: account.id, type: "EXPENSE", amountCents: 100, date: new Date(), status: "PENDING", recurringRuleId: rule.id },
      });
    });
    const blocked = await deleteTransaction({ id: occ.id });
    expect(blocked.ok).toBe(false);

    const avulso = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: account.id, type: "EXPENSE", amountCents: 100, date: new Date(), status: "PENDING" } }));
    const ok = await deleteTransaction({ id: avulso.id });
    expect(ok.ok).toBe(true);
  });
});

describe("updateTransaction — description=null zera a descrição (dívida Fase 1)", () => {
  it("enviar description: null limpa o campo (não mantém o valor antigo)", async () => {
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta", type: "CHECKING" } }));
    const tx = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: account.id, type: "EXPENSE", amountCents: 100, date: new Date(), description: "antigo", status: "CLEARED" } }));
    const res = await updateTransaction({ id: tx.id, description: null });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.description).toBeNull();
  });
});
