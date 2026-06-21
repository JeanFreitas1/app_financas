"use server";
import { defineAction } from "./defineAction";
import type { ScopedPrismaClient } from "../tenant";
import { generateDueOccurrencesWith } from "../recurrence/generate";
import {
  createRecurringRuleSchema,
  updateRecurringRuleSchema,
  deleteRecurringRuleSchema,
  confirmPendingSchema,
} from "../validation/recurring";

type Kind = "AUTOMATICA" | "FIXA_CONFIRMO" | "ESTIMATIVA";

function deriveFlags(kind: Kind): { autoPost: boolean; isEstimate: boolean } {
  if (kind === "AUTOMATICA") return { autoPost: true, isEstimate: false };
  if (kind === "ESTIMATIVA") return { autoPost: false, isEstimate: true };
  return { autoPost: false, isEstimate: false }; // FIXA_CONFIRMO
}

function spDate(ymd: string): Date {
  return new Date(ymd + "T12:00:00-03:00");
}

async function assertRefs(db: ScopedPrismaClient, accountId: string, categoryId?: string | null) {
  if (!(await db.account.findUnique({ where: { id: accountId } })))
    throw new Error("Conta não pertence ao espaço");
  if (categoryId && !(await db.category.findUnique({ where: { id: categoryId } })))
    throw new Error("Categoria não pertence ao espaço");
}

export const createRecurringRule = defineAction(createRecurringRuleSchema, async (db, ctx, input) => {
  await assertRefs(db, input.accountId, input.categoryId);
  const { autoPost, isEstimate } = deriveFlags(input.kind);
  const rule = await db.recurringRule.create({
    data: {
      name: input.name,
      accountId: input.accountId,
      categoryId: input.categoryId ?? null,
      type: input.type,
      amountCents: input.amountCents,
      autoPost,
      isEstimate,
      frequency: input.frequency,
      dayOfMonth: input.dayOfMonth ?? null,
      startDate: spDate(input.startDate),
      endDate: input.endDate ? spDate(input.endDate) : null,
    },
  });
  await generateDueOccurrencesWith(db, ctx.workspaceId);
  return rule;
});

export const updateRecurringRule = defineAction(updateRecurringRuleSchema, async (db, ctx, input) => {
  const r = await db.recurringRule.findUnique({ where: { id: input.id } });
  if (!r) throw new Error("Recorrência não encontrada");
  if (input.accountId || input.categoryId !== undefined)
    await assertRefs(db, input.accountId ?? r.accountId, input.categoryId);
  const flags = input.kind ? deriveFlags(input.kind) : { autoPost: r.autoPost, isEstimate: r.isEstimate };
  const updated = await db.recurringRule.update({
    where: { id: input.id },
    data: {
      name: input.name ?? r.name,
      accountId: input.accountId ?? r.accountId,
      categoryId: input.categoryId === undefined ? r.categoryId : input.categoryId,
      type: input.type ?? r.type,
      amountCents: input.amountCents ?? r.amountCents,
      autoPost: flags.autoPost,
      isEstimate: flags.isEstimate,
      frequency: input.frequency ?? r.frequency,
      dayOfMonth: input.dayOfMonth === undefined ? r.dayOfMonth : input.dayOfMonth,
      startDate: input.startDate ? spDate(input.startDate) : r.startDate,
      endDate: input.endDate === undefined ? r.endDate : input.endDate ? spDate(input.endDate) : null,
    },
  });
  // Reconciliação: apaga PENDING desta regra e regenera; CLEARED é histórico (intocado).
  await db.transaction.deleteMany({ where: { recurringRuleId: input.id, status: "PENDING" } });
  await generateDueOccurrencesWith(db, ctx.workspaceId);
  return updated;
});

export const deleteRecurringRule = defineAction(deleteRecurringRuleSchema, async (db, _ctx, input) => {
  const r = await db.recurringRule.findUnique({ where: { id: input.id } });
  if (!r) throw new Error("Recorrência não encontrada");
  await db.transaction.updateMany({
    where: { recurringRuleId: input.id, status: "CLEARED" },
    data: { recurringRuleId: null },
  });
  await db.transaction.deleteMany({ where: { recurringRuleId: input.id, status: "PENDING" } });
  await db.recurringRule.delete({ where: { id: input.id } });
  return { id: input.id };
});

export const confirmPending = defineAction(confirmPendingSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.status !== "PENDING") throw new Error("Lançamento já confirmado");
  return db.transaction.update({
    where: { id: input.id },
    data: { status: "CLEARED", amountCents: input.finalAmountCents ?? t.amountCents },
  });
});
