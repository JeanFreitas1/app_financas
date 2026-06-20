"use server";
import { defineAction } from "./defineAction";
import { createAccountSchema, updateAccountSchema, archiveAccountSchema } from "../validation/accounts";
import { accountsWithBalance } from "../data/accounts";
import { z } from "zod";

export const createAccount = defineAction(createAccountSchema, async (db, _ctx, input) =>
  db.account.create({ data: { name: input.name, type: input.type, openingBalanceCents: input.openingBalanceCents } }));

export const updateAccount = defineAction(updateAccountSchema, async (db, _ctx, input) => {
  const acc = await db.account.findUnique({ where: { id: input.id } }); // RLS escopa
  if (!acc) throw new Error("Conta não encontrada");
  return db.account.update({ where: { id: input.id }, data: { name: input.name ?? acc.name } });
});

export const archiveAccount = defineAction(archiveAccountSchema, async (db, _ctx, input) => {
  const acc = await db.account.findUnique({ where: { id: input.id } });
  if (!acc) throw new Error("Conta não encontrada");
  return db.account.update({ where: { id: input.id }, data: { archived: true } });
});

// Read de action usa o `db` EM ESCOPO (não getAccountsWithBalance, que abriria outra transação).
export const listAccounts = defineAction(z.object({}).optional(), async (db, ctx) =>
  accountsWithBalance(db, ctx.workspaceId));
