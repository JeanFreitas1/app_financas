import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { noonSP } from "../domain/recurrence";
import { todayInSP } from "../validation/_shared";
import { invoiceMonthForPurchase, closingDateFor, dueDateFor } from "../domain/cardInvoice";

function todaySPNoon(): Date {
  const [y, m, d] = todayInSP().split("-").map(Number);
  return noonSP(y, m, d);
}

/**
 * NÚCLEO: garante (idempotente) a CardInvoice da compra e devolve seu id. Recebe `db` JÁ escopado.
 * Usa createMany({skipDuplicates}) + findUnique (mesmo padrão da recorrência) — NÃO upsert:
 * o RelaxCreate em lib/tenant.ts só relaxa create/createMany; o `create` do upsert exigiria
 * workspaceId estático e quebraria o tsc (a extension injeta workspaceId só em runtime).
 */
export async function ensureInvoiceForPurchaseWith(
  db: ScopedPrismaClient,
  _workspaceId: string,
  account: { id: string; closingDay: number; dueDay: number },
  purchaseDate: Date,
): Promise<string> {
  const month = invoiceMonthForPurchase(purchaseDate, account.closingDay);
  const closingDate = closingDateFor(month, account.closingDay);
  const dueDate = dueDateFor(month, account.closingDay, account.dueDay);
  await db.cardInvoice.createMany({
    data: [{ accountId: account.id, month, closingDate, dueDate, status: "OPEN" }],
    skipDuplicates: true, // idempotente via @@unique([accountId, month])
  });
  const inv = await db.cardInvoice.findUnique({
    where: { accountId_month: { accountId: account.id, month } },
  });
  if (!inv) throw new Error("Falha ao garantir fatura");
  return inv.id;
}

/** NÚCLEO: fecha faturas OPEN cujo fechamento já passou. Nunca toca PAID. */
export async function matureInvoicesWith(db: ScopedPrismaClient, _workspaceId: string): Promise<void> {
  await db.cardInvoice.updateMany({
    where: { status: "OPEN", closingDate: { lte: todaySPNoon() } },
    data: { status: "CLOSED" },
  });
}

/** WRAPPER RSC: abre o próprio withWorkspace (write fora de defineAction; precedente = generateDueOccurrences). */
export async function matureCardInvoices(workspaceId: string): Promise<void> {
  await withWorkspace(workspaceId, (db) => matureInvoicesWith(db, workspaceId));
}
