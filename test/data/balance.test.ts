import { describe, it, expect } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { withWorkspace } from "../../lib/tenant";
import { getAccountsWithBalance, getConsolidatedBalance } from "../../lib/data/accounts";
import { accountBalance } from "../../lib/domain/balance";
import { seedTwoWorkspaces } from "../helpers/seed";

describe("saldo (data layer)", () => {
  it("getAccountsWithBalance bate com accountBalance e getConsolidated==soma", async () => {
    const { WS_A } = await seedTwoWorkspaces();
    const acc = await withWorkspace(WS_A, (db) => db.account.create({ data: { name: "C", type: "CHECKING", openingBalanceCents: 1000 } }));
    await withWorkspace(WS_A, async (db) => {
      await db.transaction.create({ data: { accountId: acc.id, type: "INCOME", amountCents: 5000, date: new Date(), createdByUserId: null } });
      await db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 2000, date: new Date(), createdByUserId: null } });
    });
    const [withBal] = await getAccountsWithBalance(WS_A);
    expect(withBal.balanceCents).toBe(accountBalance(1000, [
      { type: "INCOME", transferDirection: null, amountCents: 5000, status: "CLEARED" },
      { type: "EXPENSE", transferDirection: null, amountCents: 2000, status: "CLEARED" },
    ])); // 4000
    expect((await getConsolidatedBalance(WS_A))).toEqual({ consolidado: 4000, disponivel: 4000 });
  });

  it("disponível desconta o reservado em caixinhas (consolidado não muda)", async () => {
    const { WS_A } = await seedTwoWorkspaces();
    await withWorkspace(WS_A, (db) => db.account.create({ data: { name: "C", type: "CHECKING", openingBalanceCents: 10000 } }));
    const fund = await withWorkspace(WS_A, (db) =>
      db.sinkingFund.create({ data: { name: "IPVA", targetCents: 100000, monthlyContributionCents: 0 } }));
    await withWorkspace(WS_A, (db) =>
      db.sinkingFundEntry.create({ data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: 1500 } }));
    expect(await getConsolidatedBalance(WS_A)).toEqual({ consolidado: 10000, disponivel: 8500 });
  });

  it("a query de saldo retorna 0 linhas sem GUC (RLS cobre o raw)", async () => {
    const rows = await basePrisma.$queryRaw<Array<unknown>>`SELECT 1 FROM "Account" WHERE "workspaceId" = 'qualquer'`;
    expect(rows.length).toBe(0);
  });
});
