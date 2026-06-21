import { noonSP, lastDayOfMonth, addMonths } from "./recurrence";

function ym(year: number, month1: number): string {
  return `${year}-${String(month1).padStart(2, "0")}`;
}

/** Mês ("YYYY-MM") da fatura em que uma compra cai: compra após o fechamento vai pra fatura do mês seguinte. */
export function invoiceMonthForPurchase(purchaseDate: Date, closingDay: number): string {
  const y = purchaseDate.getUTCFullYear();
  const m1 = purchaseDate.getUTCMonth() + 1;
  const day = purchaseDate.getUTCDate();
  const effClosing = Math.min(closingDay, lastDayOfMonth(y, m1));
  if (day <= effClosing) return ym(y, m1);
  const next = addMonths(noonSP(y, m1, 1), 1);
  return ym(next.getUTCFullYear(), next.getUTCMonth() + 1);
}

/** Data de fechamento (noon SP) da fatura do mês, com clamp pro último dia. */
export function closingDateFor(month: string, closingDay: number): Date {
  const [y, m1] = month.split("-").map(Number);
  return noonSP(y, m1, Math.min(closingDay, lastDayOfMonth(y, m1)));
}

/** Data de vencimento (noon SP). dueDay<=closingDay → mês seguinte ao fechamento; senão mesmo mês. */
export function dueDateFor(month: string, closingDay: number, dueDay: number): Date {
  const [y, m1] = month.split("-").map(Number);
  if (dueDay > closingDay) {
    return noonSP(y, m1, Math.min(dueDay, lastDayOfMonth(y, m1)));
  }
  const next = addMonths(noonSP(y, m1, 1), 1);
  const ny = next.getUTCFullYear();
  const nm1 = next.getUTCMonth() + 1;
  return noonSP(ny, nm1, Math.min(dueDay, lastDayOfMonth(ny, nm1)));
}

export type InvoiceLite = { month: string; status: "OPEN" | "CLOSED" | "PAID"; totalCents: number };

/**
 * Resumo do cartão a partir das faturas:
 * - dueCents: faturas com month <= ciclo atual e status != PAID (o que entra no "disponível").
 * - currentInvoiceCents: só a fatura do ciclo atual (status != PAID).
 * - usedCents: todas as faturas != PAID (limite usado, inclui parcelas futuras).
 * Comparação de "YYYY-MM" é lexicográfica (correta para datas ISO truncadas).
 */
export function summarizeCard(
  invoices: InvoiceLite[],
  currentBillingMonth: string,
): { dueCents: number; currentInvoiceCents: number; usedCents: number } {
  let dueCents = 0;
  let currentInvoiceCents = 0;
  let usedCents = 0;
  for (const inv of invoices) {
    if (inv.status === "PAID") continue;
    usedCents += inv.totalCents;
    if (inv.month <= currentBillingMonth) dueCents += inv.totalCents;
    if (inv.month === currentBillingMonth) currentInvoiceCents += inv.totalCents;
  }
  return { dueCents, currentInvoiceCents, usedCents };
}
