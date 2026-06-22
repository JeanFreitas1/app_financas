import "server-only";
import type { PrismaClient } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";

export type BudgetRow = {
  categoryId: string;
  name: string;
  icon: string | null;
  color: string | null;
  orcadoCents: number;
  realizadoCents: number;
  projetadoCents: number;
};

/**
 * NÚCLEO: uma linha por categoria de despesa NÃO-arquivada (mesmo sem gasto e sem orçamento).
 * Base da query é "Category" (não "Transaction") — senão categorias sem gasto sumiriam.
 * O filtro de mês/tipo fica no ON do LEFT JOIN (no WHERE droparia categorias sem tx no mês).
 * $queryRaw → workspaceId explícito.
 */
export async function budgetOverviewWith(db: ScopedPrismaClient, workspaceId: string, month: string): Promise<BudgetRow[]> {
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT c.id AS "categoryId", c.name AS "name", c.icon AS "icon", c.color AS "color",
           COALESCE(c."monthlyBudgetCents", 0)::int AS "orcadoCents",
           COALESCE(SUM(CASE WHEN t.status = 'CLEARED' THEN t."amountCents" ELSE 0 END), 0)::int AS "realizadoCents",
           COALESCE(SUM(CASE WHEN t.status IN ('CLEARED','PENDING') THEN t."amountCents" ELSE 0 END), 0)::int AS "projetadoCents"
    FROM "Category" c
    LEFT JOIN "Transaction" t
      ON t."categoryId" = c.id AND t."workspaceId" = c."workspaceId"
      AND t.type = 'EXPENSE' AND to_char(t.date, 'YYYY-MM') = ${month}
    WHERE c."workspaceId" = ${workspaceId} AND c.type = 'EXPENSE' AND c.archived = false
    GROUP BY c.id, c.name, c.icon, c.color, c."monthlyBudgetCents"
    ORDER BY "realizadoCents" DESC, c.name ASC
  `) as BudgetRow[];
  return rows.map((r) => ({
    ...r,
    orcadoCents: Number(r.orcadoCents),
    realizadoCents: Number(r.realizadoCents),
    projetadoCents: Number(r.projetadoCents),
  }));
}

/** WRAPPER RSC: visão de orçamento do mês (default = mês corrente). */
export async function getBudgetOverview(workspaceId: string, month: string = todayInSP().slice(0, 7)): Promise<BudgetRow[]> {
  return withWorkspace(workspaceId, (db) => budgetOverviewWith(db, workspaceId, month));
}
