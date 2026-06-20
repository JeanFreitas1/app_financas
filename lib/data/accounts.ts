import "server-only";
import type { Account, PrismaClient } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";

export type AccountWithBalance = Account & { balanceCents: number };

// NÚCLEO: recebe o `db` JÁ escopado (tx de withWorkspace OU o db de uma action).
// NÃO abre withWorkspace — evita transação aninhada quando chamado de dentro de uma action.
export async function accountsWithBalance(db: ScopedPrismaClient, workspaceId: string): Promise<AccountWithBalance[]> {
  const accounts = await db.account.findMany({ orderBy: { id: "asc" } });
  const rows = await (db as unknown as PrismaClient).$queryRaw`
    SELECT a.id AS "accountId",
      (a."openingBalanceCents" + COALESCE(SUM(CASE
         WHEN t.type = 'INCOME' THEN t."amountCents"
         WHEN t.type = 'EXPENSE' THEN -t."amountCents"
         WHEN t.type = 'TRANSFER' AND t."transferDirection" = 'IN' THEN t."amountCents"
         WHEN t.type = 'TRANSFER' AND t."transferDirection" = 'OUT' THEN -t."amountCents"
         ELSE 0 END), 0))::int AS "balanceCents"
    FROM "Account" a
    LEFT JOIN "Transaction" t
      ON t."accountId" = a.id AND t."workspaceId" = a."workspaceId" AND t.status = 'CLEARED'
    WHERE a."workspaceId" = ${workspaceId}
    GROUP BY a.id, a."openingBalanceCents"` as Array<{ accountId: string; balanceCents: number }>;
  const map = new Map(rows.map((r: { accountId: string; balanceCents: number }) => [r.accountId, Number(r.balanceCents)]));
  return accounts.map((a) => ({ ...a, balanceCents: map.get(a.id) ?? a.openingBalanceCents }));
}

// WRAPPERS pra RSC (abrem o próprio withWorkspace). NUNCA chamar de dentro de uma action.
export async function getAccountsWithBalance(workspaceId: string): Promise<AccountWithBalance[]> {
  return withWorkspace(workspaceId, (db) => accountsWithBalance(db, workspaceId));
}

export async function getConsolidatedBalance(workspaceId: string): Promise<{ consolidado: number; disponivel: number }> {
  const accounts = await getAccountsWithBalance(workspaceId);
  const consolidado = accounts.reduce((s, a) => s + a.balanceCents, 0);
  return { consolidado, disponivel: consolidado }; // cartões(F3)/caixinhas(F5) = 0
}
