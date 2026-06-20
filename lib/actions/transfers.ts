"use server";
import { randomUUID } from "node:crypto";
import { defineAction } from "./defineAction";
import type { ScopedPrismaClient } from "../tenant";
import {
  createTransferSchema,
  updateTransferSchema,
  deleteTransferSchema,
} from "../validation/transactions";

async function activeAccount(db: ScopedPrismaClient, id: string) {
  const a = await db.account.findUnique({ where: { id } });
  if (!a) throw new Error("Conta não pertence ao espaço");
  if (a.archived) throw new Error("Conta arquivada");
  return a;
}

export const createTransfer = defineAction(createTransferSchema, async (db, ctx, input) => {
  await activeAccount(db, input.fromAccountId);
  await activeAccount(db, input.toAccountId);
  const transferGroupId = randomUUID();
  const date = new Date(input.date + "T12:00:00-03:00");
  const base = {
    amountCents: input.amountCents,
    type: "TRANSFER" as const,
    date,
    description: input.description ?? null,
    status: "CLEARED" as const,
    transferGroupId,
    createdByUserId: ctx.userId,
    categoryId: null,
  };
  await db.transaction.createMany({
    data: [
      { ...base, accountId: input.fromAccountId, transferDirection: "OUT" },
      { ...base, accountId: input.toAccountId, transferDirection: "IN" },
    ],
  });
  return { transferGroupId };
});

export const updateTransfer = defineAction(updateTransferSchema, async (db, _ctx, input) => {
  const legs = await db.transaction.findMany({ where: { transferGroupId: input.transferGroupId } });
  if (legs.length !== 2) throw new Error("Transferência não encontrada");
  const date = new Date(input.date + "T12:00:00-03:00");
  await db.transaction.updateMany({
    where: { transferGroupId: input.transferGroupId },
    data: {
      amountCents: input.amountCents,
      date,
      description: input.description ?? null,
    },
  });
  return { transferGroupId: input.transferGroupId };
});

export const deleteTransfer = defineAction(deleteTransferSchema, async (db, _ctx, input) => {
  await db.transaction.deleteMany({ where: { transferGroupId: input.transferGroupId } });
  return { transferGroupId: input.transferGroupId };
});
