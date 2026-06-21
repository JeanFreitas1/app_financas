import { z } from "zod";
import { cents } from "./_shared";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const kind = z.enum(["AUTOMATICA", "FIXA_CONFIRMO", "ESTIMATIVA"]);
const frequency = z.enum(["WEEKLY", "MONTHLY", "YEARLY"]);
const txType = z.enum(["EXPENSE", "INCOME"]);
const dayOfMonth = z.number().int().min(1).max(31);

export const createRecurringRuleSchema = z
  .object({
    name: z.string().min(1),
    accountId: z.string().min(1),
    categoryId: z.string().nullish(),
    type: txType,
    amountCents: cents,
    kind,
    frequency,
    dayOfMonth: dayOfMonth.nullish(),
    startDate: ymd,
    endDate: ymd.nullish(),
  })
  .refine((v) => v.frequency === "WEEKLY" || v.dayOfMonth != null, {
    message: "Informe o dia do mês",
    path: ["dayOfMonth"],
  });

export const updateRecurringRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  accountId: z.string().min(1).optional(),
  categoryId: z.string().nullish(),
  type: txType.optional(),
  amountCents: cents.optional(),
  kind: kind.optional(),
  frequency: frequency.optional(),
  dayOfMonth: dayOfMonth.nullish(),
  startDate: ymd.optional(),
  endDate: ymd.nullish(),
});

export const deleteRecurringRuleSchema = z.object({ id: z.string().min(1) });

export const confirmPendingSchema = z.object({
  id: z.string().min(1),
  finalAmountCents: z.number().int().positive("Informe um valor maior que zero.").optional(),
});
