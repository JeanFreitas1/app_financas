import "server-only";
import type { Account, PrismaClient } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { cardDerivedWith } from "./cardInvoices";

export type AccountWithBalance = Account & {
  balanceCents: number;
  // derivados de cartão (preenchidos só p/ CREDIT_CARD, via merge na tela Contas)
  currentInvoiceCents?: number;
  invoiceDueCents?: number;
  creditUsedCents?: number;
  daysToClosing?: number | null;
  daysToDue?: number | null;
};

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
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = accounts.filter((a) => a.type !== "CREDIT_CARD").reduce((s, a) => s + a.balanceCents, 0);
    const cards = accounts.flatMap((a) =>
      a.type === "CREDIT_CARD" && a.closingDay != null && a.dueDay != null
        ? [{ id: a.id, closingDay: a.closingDay, dueDay: a.dueDay }]
        : [],
    );
    const derived = await cardDerivedWith(db, workspaceId, cards);
    const devido = [...derived.values()].reduce((s, d) => s + d.invoiceDueCents, 0);
    return { consolidado, disponivel: consolidado - devido };
  });
}
