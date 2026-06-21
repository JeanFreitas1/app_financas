"use server";
import { randomUUID } from "node:crypto";
import { defineAction } from "./defineAction";
import { payCardInvoiceSchema } from "../validation/cardInvoices";
import { todayInSP } from "../validation/_shared";

export const payCardInvoice = defineAction(payCardInvoiceSchema, async (db, ctx, input) => {
  const invoice = await db.cardInvoice.findUnique({ where: { id: input.invoiceId } });
  if (!invoice) throw new Error("Fatura não encontrada");
  if (invoice.status === "PAID") throw new Error("Fatura já paga");

  const from = await db.account.findUnique({ where: { id: input.fromAccountId } });
  if (!from) throw new Error("Conta de origem não pertence ao espaço");
  if (from.type === "CREDIT_CARD") throw new Error("Pague a fatura a partir de uma conta de ativo");
  if (from.archived) throw new Error("Conta arquivada");

  const agg = await db.transaction.aggregate({
    where: { cardInvoiceId: input.invoiceId, type: "EXPENSE" },
    _sum: { amountCents: true },
  });
  const total = agg._sum.amountCents ?? 0;
  if (total <= 0) throw new Error("Fatura sem valor a pagar");

  const transferGroupId = randomUUID();
  const date = new Date(todayInSP() + "T12:00:00-03:00");
  const base = {
    amountCents: total,
    type: "TRANSFER" as const,
    date,
    description: `Pagamento fatura ${invoice.month}`,
    status: "CLEARED" as const,
    transferGroupId,
    createdByUserId: ctx.userId,
    categoryId: null,
  };
  await db.transaction.createMany({
    data: [
      { ...base, accountId: input.fromAccountId, transferDirection: "OUT" },
      { ...base, accountId: invoice.accountId, transferDirection: "IN" },
    ],
  });
  await db.cardInvoice.update({ where: { id: input.invoiceId }, data: { status: "PAID" } });
  return { invoiceId: input.invoiceId, paidCents: total };
});
