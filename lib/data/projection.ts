import "server-only";
import type { PrismaClient, TxType, TransferDirection } from "@prisma/client";
import { withWorkspace } from "../tenant";
import { accountsWithBalance } from "./accounts";
import { cardDerivedWith } from "./cardInvoices";
import { signedAmountCents } from "../domain/balance";
import { monthlyProjection, nextMonthKeys, monthKeyOf, type MonthlyPoint } from "../domain/projection";
import { todayInSP } from "../validation/_shared";

export type UpcomingItem = {
  id: string;
  date: Date;
  description: string | null;
  accountName: string;
  type: TxType;
  transferDirection: TransferDirection | null;
  amountCents: number;
};
export type PendingItem = UpcomingItem & { isEstimate: boolean };

export async function getProjection(workspaceId: string, months = 12): Promise<MonthlyPoint[]> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = accounts.filter((a) => a.type !== "CREDIT_CARD").reduce((s, a) => s + a.balanceCents, 0);
    const pending = await db.transaction.findMany({ where: { status: "PENDING", account: { type: { not: "CREDIT_CARD" } } } });
    const deltas = pending.map((t) => ({ date: t.date, deltaCents: signedAmountCents(t) }));
    return monthlyProjection(consolidado, deltas, nextMonthKeys(todayInSP(), months));
  });
}

export async function getBalanceWithForecast(
  workspaceId: string,
): Promise<{ consolidado: number; disponivel: number; previstoFimMes: number }> {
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
    const thisMonth = todayInSP().slice(0, 7);
    const pending = await db.transaction.findMany({ where: { status: "PENDING", account: { type: { not: "CREDIT_CARD" } } } });
    const upToMonthEnd = pending.reduce(
      (s, t) => (monthKeyOf(t.date) <= thisMonth ? s + signedAmountCents(t) : s),
      0,
    );
    return { consolidado, disponivel: consolidado - devido, previstoFimMes: consolidado + upToMonthEnd };
  });
}

export async function getCashflow(
  workspaceId: string,
  monthKey = todayInSP().slice(0, 7),
): Promise<{ receita: number; despesa: number }> {
  return withWorkspace(workspaceId, async (db) => {
    // Invariante: toda data é gravada a meio-dia SP (= 15:00 UTC), longe da virada do mês,
    // então o mês do timestamp armazenado == o mês SP. `to_char(t.date,'YYYY-MM')` basta.
    const rows = (await (db as unknown as PrismaClient).$queryRaw`
      SELECT t.type AS "type", COALESCE(SUM(t."amountCents"), 0)::int AS "total"
      FROM "Transaction" t
      WHERE t."workspaceId" = ${workspaceId}
        AND t.status = 'CLEARED'
        AND to_char(t.date, 'YYYY-MM') = ${monthKey}
        AND t.type IN ('INCOME', 'EXPENSE')
      GROUP BY t.type`) as Array<{ type: TxType; total: number }>;
    const receita = Number(rows.find((r) => r.type === "INCOME")?.total ?? 0);
    const despesa = Number(rows.find((r) => r.type === "EXPENSE")?.total ?? 0);
    return { receita, despesa };
  });
}

export async function getCategorySpend(
  workspaceId: string,
  monthKey = todayInSP().slice(0, 7),
): Promise<Array<{ categoryId: string | null; name: string; icon: string | null; color: string | null; totalCents: number }>> {
  return withWorkspace(workspaceId, async (db) => {
    const rows = (await (db as unknown as PrismaClient).$queryRaw`
      SELECT c.id AS "categoryId", c.name AS "name", c.icon AS "icon", c.color AS "color",
             COALESCE(SUM(t."amountCents"), 0)::int AS "totalCents"
      FROM "Transaction" t
      LEFT JOIN "Category" c ON c.id = t."categoryId"
      WHERE t."workspaceId" = ${workspaceId}
        AND t.status = 'CLEARED'
        AND t.type = 'EXPENSE'
        AND to_char(t.date, 'YYYY-MM') = ${monthKey}
      GROUP BY c.id, c.name, c.icon, c.color
      ORDER BY "totalCents" DESC`) as Array<{ categoryId: string | null; name: string | null; icon: string | null; color: string | null; totalCents: number }>;
    return rows.map((r) => ({
      categoryId: r.categoryId,
      name: r.name ?? "Sem categoria",
      icon: r.icon,
      color: r.color,
      totalCents: Number(r.totalCents),
    }));
  });
}

export async function getUpcoming(workspaceId: string, days = 30): Promise<UpcomingItem[]> {
  return withWorkspace(workspaceId, async (db) => {
    const today = new Date(todayInSP() + "T12:00:00-03:00");
    const until = new Date(today.getTime() + days * 86_400_000);
    const rows = await db.transaction.findMany({
      where: { status: "PENDING", date: { gt: today, lte: until } },
      include: { account: true },
      orderBy: { date: "asc" },
    });
    return rows.map((t) => ({
      id: t.id,
      date: t.date,
      description: t.description,
      accountName: t.account.name,
      type: t.type,
      transferDirection: t.transferDirection,
      amountCents: t.amountCents,
    }));
  });
}

export async function getPendingToConfirm(workspaceId: string): Promise<PendingItem[]> {
  return withWorkspace(workspaceId, async (db) => {
    const today = new Date(todayInSP() + "T12:00:00-03:00");
    const rows = await db.transaction.findMany({
      where: { status: "PENDING", date: { lte: today } },
      include: { account: true, recurringRule: true },
      orderBy: { date: "asc" },
    });
    return rows.map((t) => ({
      id: t.id,
      date: t.date,
      description: t.description,
      accountName: t.account.name,
      type: t.type,
      transferDirection: t.transferDirection,
      amountCents: t.amountCents,
      isEstimate: t.recurringRule?.isEstimate ?? false,
    }));
  });
}
