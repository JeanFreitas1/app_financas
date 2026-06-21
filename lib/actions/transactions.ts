"use server";
import { randomUUID } from "node:crypto";
import { defineAction } from "./defineAction";
import type { ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import { addMonths } from "../domain/recurrence";
import { splitInstallments } from "../domain/installment";
import { ensureInvoiceForPurchaseWith } from "../cardInvoice/generate";
import {
  createTransactionSchema,
  updateTransactionSchema,
  deleteTransactionSchema,
} from "../validation/transactions";

async function assertOwned(db: ScopedPrismaClient, accountId: string, categoryId?: string | null) {
  if (!(await db.account.findUnique({ where: { id: accountId } })))
    throw new Error("Conta não pertence ao espaço");
  if (categoryId && !(await db.category.findUnique({ where: { id: categoryId } })))
    throw new Error("Categoria não pertence ao espaço");
}

export const createTransaction = defineAction(createTransactionSchema, async (db, ctx, input) => {
  await assertOwned(db, input.accountId, input.categoryId);
  const account = await db.account.findUnique({ where: { id: input.accountId } });
  if (!account) throw new Error("Conta não pertence ao espaço");

  // Ramo cartão: despesa em CREDIT_CARD roteia pra fatura(s); status sempre CLEARED.
  if (account.type === "CREDIT_CARD" && input.type === "EXPENSE") {
    if (account.closingDay == null || account.dueDay == null)
      throw new Error("Cartão sem dia de fechamento/vencimento configurado");
    const card = { id: account.id, closingDay: account.closingDay, dueDay: account.dueDay };
    const n = input.installments ?? 1;
    const purchaseDate = new Date(input.date + "T12:00:00-03:00");
    const amounts = splitInstallments(input.amountCents, n);
    const groupId = n > 1 ? randomUUID() : null;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const parcelaDate = addMonths(purchaseDate, i);
      const cardInvoiceId = await ensureInvoiceForPurchaseWith(db, ctx.workspaceId, card, parcelaDate);
      rows.push({
        accountId: account.id,
        categoryId: input.categoryId ?? null,
        type: "EXPENSE" as const,
        amountCents: amounts[i],
        date: parcelaDate,
        description: input.description ?? null,
        status: "CLEARED" as const,
        cardInvoiceId,
        installmentGroupId: groupId,
        installmentSeq: n > 1 ? i + 1 : null,
        installmentTotal: n > 1 ? n : null,
        createdByUserId: ctx.userId,
      });
    }
    await db.transaction.createMany({ data: rows });
    return { count: rows.length };
  }

  // Conta líquida: comportamento atual (status por data).
  return db.transaction.create({
    data: {
      accountId: input.accountId,
      categoryId: input.categoryId ?? null,
      type: input.type,
      amountCents: input.amountCents,
      date: new Date(input.date + "T12:00:00-03:00"),
      description: input.description ?? null,
      status: input.date > todayInSP() ? "PENDING" : "CLEARED",
      createdByUserId: ctx.userId,
    },
  });
});

export const updateTransaction = defineAction(updateTransactionSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.transferGroupId) throw new Error("Use a edição de transferência");
  if (input.accountId || input.categoryId !== undefined)
    await assertOwned(db, input.accountId ?? t.accountId, input.categoryId);
  return db.transaction.update({
    where: { id: input.id },
    data: {
      accountId: input.accountId ?? t.accountId,
      categoryId: input.categoryId === undefined ? t.categoryId : input.categoryId,
      type: input.type ?? t.type,
      amountCents: input.amountCents ?? t.amountCents,
      date: input.date ? new Date(input.date + "T12:00:00-03:00") : t.date,
      description: input.description === undefined ? t.description : input.description,
    },
  });
});

export const deleteTransaction = defineAction(deleteTransactionSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.transferGroupId) throw new Error("Use a exclusão de transferência");
  if (t.recurringRuleId && t.status === "PENDING")
    throw new Error("Ocorrência de recorrência — pare ou edite pela recorrência");
  await db.transaction.delete({ where: { id: input.id } });
  return { id: input.id };
});
