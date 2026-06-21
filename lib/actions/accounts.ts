"use server";
import { defineAction } from "./defineAction";
import { createAccountSchema, updateAccountSchema, archiveAccountSchema } from "../validation/accounts";
import { accountsWithBalance } from "../data/accounts";
import { z } from "zod";

export const createAccount = defineAction(createAccountSchema, async (db, _ctx, input) => {
  const isCard = input.type === "CREDIT_CARD";
  return db.account.create({
    data: {
      name: input.name,
      type: input.type,
      openingBalanceCents: isCard ? 0 : input.openingBalanceCents,
      creditLimitCents: isCard ? input.creditLimitCents ?? null : null,
      closingDay: isCard ? input.closingDay ?? null : null,
      dueDay: isCard ? input.dueDay ?? null : null,
    },
  });
});

export const updateAccount = defineAction(updateAccountSchema, async (db, _ctx, input) => {
  const acc = await db.account.findUnique({ where: { id: input.id } }); // RLS escopa
  if (!acc) throw new Error("Conta não encontrada");
  return db.account.update({
    where: { id: input.id },
    data: {
      name: input.name ?? acc.name,
      creditLimitCents: input.creditLimitCents ?? acc.creditLimitCents,
      closingDay: input.closingDay ?? acc.closingDay,
      dueDay: input.dueDay ?? acc.dueDay,
    },
  });
});

export const archiveAccount = defineAction(archiveAccountSchema, async (db, _ctx, input) => {
  const acc = await db.account.findUnique({ where: { id: input.id } });
  if (!acc) throw new Error("Conta não encontrada");
  return db.account.update({ where: { id: input.id }, data: { archived: true } });
});

// Read de action usa o `db` EM ESCOPO (não getAccountsWithBalance, que abriria outra transação).
export const listAccounts = defineAction(z.object({}).optional(), async (db, ctx) =>
  accountsWithBalance(db, ctx.workspaceId));
