import { describe, it, expect, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { withWorkspace, TENANT_MODELS } from "../../lib/tenant";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";

// Mapeia cada model tenant para uma factory de row mínima válida.
// workspaceId é injetado pela extension — NÃO incluir aqui.
// FKs são resolvidas criando o pai dentro da mesma sessão (db escopado).
const MINIMAL: Record<string, (db: any) => Promise<unknown>> = {
  Account: (db) =>
    db.account.create({ data: { name: "C", type: "CHECKING" } }),

  Category: (db) =>
    db.category.create({ data: { name: "X", type: "EXPENSE" } }),

  Transaction: async (db) => {
    const acc = await db.account.create({ data: { name: "Acc-TX", type: "CHECKING" } });
    return db.transaction.create({
      data: {
        accountId: acc.id,
        type: "EXPENSE",
        amountCents: 100,
        date: new Date(),
      },
    });
  },

  RecurringRule: async (db) => {
    const acc = await db.account.create({ data: { name: "Acc-RR", type: "CHECKING" } });
    return db.recurringRule.create({
      data: {
        accountId: acc.id,
        type: "EXPENSE",
        name: "R",
        amountCents: 100,
        frequency: "MONTHLY",
        startDate: new Date(),
      },
    });
  },

  SinkingFund: (db) =>
    db.sinkingFund.create({
      data: { name: "S", targetCents: 1000, monthlyContributionCents: 100 },
    }),

  CardInvoice: async (db) => {
    const acc = await db.account.create({ data: { name: "Acc-CI", type: "CREDIT_CARD" } });
    return db.cardInvoice.create({
      data: {
        accountId: acc.id,
        month: "2026-06",
        closingDate: new Date(),
        dueDate: new Date(),
      },
    });
  },

  BudgetOverride: async (db) => {
    const cat = await db.category.create({ data: { name: "Cat-BO", type: "EXPENSE" } });
    return db.budgetOverride.create({
      data: {
        categoryId: cat.id,
        month: "2026-06",
        amountCents: 100,
      },
    });
  },

  SinkingFundEntry: async (db) => {
    const fund = await db.sinkingFund.create({
      data: { name: "S-E", targetCents: 1000, monthlyContributionCents: 100 },
    });
    return db.sinkingFundEntry.create({
      data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: 100 },
    });
  },
};

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("isolamento por model (RLS + extension)", () => {
  for (const model of TENANT_MODELS) {
    const delegate = model.charAt(0).toLowerCase() + model.slice(1);

    it(`${model}: basePrisma sem GUC conta 0 (fail-closed RLS)`, async () => {
      // Cria uma linha em WS_A para garantir que há dados na tabela.
      await withWorkspace(WS_A, (db) => MINIMAL[model](db));

      // Sem GUC → RLS fecha a query, retorna 0 (não lança exceção).
      const n = await (basePrisma as any)[delegate].count();
      expect(n).toBe(0);
    });

    it(`${model}: withWorkspace(WS_B) não vê linhas criadas em WS_A`, async () => {
      // Cria linha em WS_A.
      await withWorkspace(WS_A, (db) => MINIMAL[model](db));

      // WS_B não deve ver nenhuma linha criada em WS_A.
      const rows = await withWorkspace(WS_B, (db) => (db as any)[delegate].findMany());
      expect(rows).toHaveLength(0);
    });
  }
});
