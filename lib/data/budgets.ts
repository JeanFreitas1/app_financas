import "server-only";
import type { PrismaClient } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import { noonSP, addMonths } from "../domain/recurrence";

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

export type CategoryMonthPoint = { categoryId: string; name: string; month: string; totalCents: number };

/** WRAPPER RSC: realizado (EXPENSE/CLEARED) por (categoria, mês) nos últimos `months` meses (inclui o atual). */
export async function getCategoryMonthlySpend(workspaceId: string, months = 6): Promise<CategoryMonthPoint[]> {
  return withWorkspace(workspaceId, async (db) => {
    const [y, m] = todayInSP().slice(0, 7).split("-").map(Number);
    const start = addMonths(noonSP(y, m, 1), -(months - 1));
    const startMonth = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`;
    const rows = (await (db as unknown as PrismaClient).$queryRaw`
      SELECT t."categoryId" AS "categoryId", c.name AS "name",
             to_char(t.date, 'YYYY-MM') AS "month",
             COALESCE(SUM(t."amountCents"), 0)::int AS "totalCents"
      FROM "Transaction" t
      JOIN "Category" c ON c.id = t."categoryId" AND c."workspaceId" = t."workspaceId"
      WHERE t."workspaceId" = ${workspaceId}
        AND t.type = 'EXPENSE' AND t.status = 'CLEARED' AND c.type = 'EXPENSE'
        AND to_char(t.date, 'YYYY-MM') >= ${startMonth}
      GROUP BY t."categoryId", c.name, to_char(t.date, 'YYYY-MM')
      ORDER BY "month" ASC
    `) as CategoryMonthPoint[];
    return rows.map((r) => ({ ...r, totalCents: Number(r.totalCents) }));
  });
}
