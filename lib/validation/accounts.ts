import { z } from "zod";

export const createAccountSchema = z
  .object({
    name: z.string().min(1),
    type: z.enum(["CHECKING", "SAVINGS", "CASH", "CREDIT_CARD"]),
    openingBalanceCents: z.number().int().default(0),
    creditLimitCents: z.number().int().nonnegative().optional(),
    closingDay: z.number().int().min(1).max(31).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "CREDIT_CARD") {
      if (v.closingDay == null)
        ctx.addIssue({ code: "custom", message: "Dia de fechamento obrigatório", path: ["closingDay"] });
      if (v.dueDay == null)
        ctx.addIssue({ code: "custom", message: "Dia de vencimento obrigatório", path: ["dueDay"] });
    }
  });

export const updateAccountSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  creditLimitCents: z.number().int().nonnegative().optional(),
  closingDay: z.number().int().min(1).max(31).optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
});

export const archiveAccountSchema = z.object({ id: z.string().min(1) });
