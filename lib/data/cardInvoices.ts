import "server-only";
import type { PrismaClient, InvoiceStatus, AccountType } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import { invoiceMonthForPurchase, summarizeCard, closingDateFor, dueDateFor } from "../domain/cardInvoice";

export type CardInvoiceRow = {
  id: string;
  accountId: string;
  cardName: string;
  month: string;
  closingDate: Date;
  dueDate: Date;
  status: InvoiceStatus;
  totalCents: number;
};

/** NÚCLEO: todas as faturas do espaço com o total de DESPESAS somado por fatura. $queryRaw → workspaceId explícito. */
export async function cardInvoiceRowsWith(db: ScopedPrismaClient, workspaceId: string): Promise<CardInvoiceRow[]> {
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT ci.id, ci."accountId", a.name AS "cardName", ci.month,
           ci."closingDate", ci."dueDate", ci.status,
           COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t."amountCents" ELSE 0 END), 0)::int AS "totalCents"
    FROM "CardInvoice" ci
    JOIN "Account" a ON a.id = ci."accountId" AND a."workspaceId" = ci."workspaceId"
    LEFT JOIN "Transaction" t ON t."cardInvoiceId" = ci.id AND t."workspaceId" = ci."workspaceId"
    WHERE ci."workspaceId" = ${workspaceId}
    GROUP BY ci.id, ci."accountId", a.name, ci.month, ci."closingDate", ci."dueDate", ci.status
  ` ) as CardInvoiceRow[];
  return rows.map((r) => ({ ...r, totalCents: Number(r.totalCents) }));
}

export type CardDerived = {
  accountId: string;
  currentInvoiceCents: number;
  invoiceDueCents: number;
  creditUsedCents: number;
  daysToClosing: number | null;
  daysToDue: number | null;
};

const DAY_MS = 86_400_000;

/** NÚCLEO: derivados por cartão (fatura atual, devido, limite usado, dias). */
export async function cardDerivedWith(
  db: ScopedPrismaClient,
  workspaceId: string,
  cards: { id: string; closingDay: number; dueDay: number }[],
): Promise<Map<string, CardDerived>> {
  const rows = await cardInvoiceRowsWith(db, workspaceId);
  const today = new Date(todayInSP() + "T12:00:00-03:00");
  const map = new Map<string, CardDerived>();
  for (const card of cards) {
    const invs = rows.filter((r) => r.accountId === card.id);
    const currentMonth = invoiceMonthForPurchase(today, card.closingDay);
    const { dueCents, currentInvoiceCents, usedCents } = summarizeCard(
      invs.map((r) => ({ month: r.month, status: r.status, totalCents: r.totalCents })),
      currentMonth,
    );
    // Sem fatura no ciclo (cartão recém-criado) as datas vêm da configuração do cartão:
    // o card mostra "Fecha em Nd · Vence em Nd" desde o primeiro dia, nunca negativos.
    const currentInv = invs.find((r) => r.month === currentMonth);
    const closingDate = currentInv?.closingDate ?? closingDateFor(currentMonth, card.closingDay);
    const dueDate = currentInv?.dueDate ?? dueDateFor(currentMonth, card.closingDay, card.dueDay);
    map.set(card.id, {
      accountId: card.id,
      currentInvoiceCents,
      invoiceDueCents: dueCents,
      creditUsedCents: usedCents,
      daysToClosing: Math.max(0, Math.ceil((closingDate.getTime() - today.getTime()) / DAY_MS)),
      daysToDue: Math.max(0, Math.ceil((dueDate.getTime() - today.getTime()) / DAY_MS)),
    });
  }
  return map;
}

/** NÚCLEO: total devido de faturas do espaço (cartões com closing/due configurados). */
export async function invoiceDueCentsWith(
  db: ScopedPrismaClient,
  workspaceId: string,
  accounts: Array<{ id: string; type: AccountType; closingDay: number | null; dueDay: number | null }>,
): Promise<number> {
  const cards = accounts.flatMap((a) =>
    a.type === "CREDIT_CARD" && a.closingDay != null && a.dueDay != null
      ? [{ id: a.id, closingDay: a.closingDay, dueDay: a.dueDay }]
      : [],
  );
  const derived = await cardDerivedWith(db, workspaceId, cards);
  return [...derived.values()].reduce((s, d) => s + d.invoiceDueCents, 0);
}

/** WRAPPER RSC: derivados de todos os cartões do espaço. */
export async function getCardDerived(workspaceId: string): Promise<Map<string, CardDerived>> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await db.account.findMany({ where: { type: "CREDIT_CARD" } });
    const cards = accounts.flatMap((a) =>
      a.closingDay != null && a.dueDay != null ? [{ id: a.id, closingDay: a.closingDay, dueDay: a.dueDay }] : [],
    );
    return cardDerivedWith(db, workspaceId, cards);
  });
}

export type UpcomingInvoice = { id: string; dueDate: Date; cardName: string; month: string; totalCents: number };

/** WRAPPER RSC: faturas a vencer (não pagas, com valor, dueDate >= hoje), ordenadas por vencimento. */
export async function getUpcomingInvoices(workspaceId: string): Promise<UpcomingInvoice[]> {
  return withWorkspace(workspaceId, async (db) => {
    const rows = await cardInvoiceRowsWith(db, workspaceId);
    const today = new Date(todayInSP() + "T12:00:00-03:00");
    return rows
      .filter((r) => r.status !== "PAID" && r.totalCents > 0 && r.dueDate.getTime() >= today.getTime())
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
      .map((r) => ({ id: r.id, dueDate: r.dueDate, cardName: r.cardName, month: r.month, totalCents: r.totalCents }));
  });
}

export type CardInvoiceView = {
  id: string;
  month: string;
  closingDate: Date;
  dueDate: Date;
  status: InvoiceStatus;
  totalCents: number;
};

/** WRAPPER RSC: faturas de um cartão (mais recentes primeiro), p/ a tela de detalhe. */
export async function getCardInvoices(workspaceId: string, accountId: string): Promise<CardInvoiceView[]> {
  return withWorkspace(workspaceId, async (db) => {
    const rows = await cardInvoiceRowsWith(db, workspaceId);
    return rows
      .filter((r) => r.accountId === accountId)
      .sort((a, b) => (a.month < b.month ? 1 : -1))
      .map((r) => ({ id: r.id, month: r.month, closingDate: r.closingDate, dueDate: r.dueDate, status: r.status, totalCents: r.totalCents }));
  });
}
