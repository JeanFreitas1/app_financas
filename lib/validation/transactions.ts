import { z } from "zod";
import { cents, pastOrToday, futureOkDate } from "./_shared";

export const createTransactionSchema = z.object({
  accountId: z.string().min(1),
  categoryId: z.string().nullish(),
  type: z.enum(["EXPENSE", "INCOME"]), // TRANSFER vai por createTransfer
  amountCents: cents,
  date: futureOkDate,
  description: z.string().nullish(),
  installments: z.number().int().min(1).max(36).optional(),
});

export const updateTransactionSchema = createTransactionSchema.partial().extend({ id: z.string().min(1) });

export const deleteTransactionSchema = z.object({ id: z.string().min(1) });

export const createTransferSchema = z
  .object({
    fromAccountId: z.string().min(1),
    toAccountId: z.string().min(1),
    amountCents: cents,
    date: pastOrToday,
    description: z.string().nullish(),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, {
    message: "Contas devem ser diferentes",
    path: ["toAccountId"],
  });

export const updateTransferSchema = z.object({
  transferGroupId: z.string().min(1),
  amountCents: cents,
  date: pastOrToday,
  description: z.string().nullish(),
});

export const deleteTransferSchema = z.object({ transferGroupId: z.string().min(1) });
