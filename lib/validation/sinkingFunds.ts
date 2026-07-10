import { z } from "zod";

export const createSinkingFundSchema = z.object({
  name: z.string().min(1).max(60),
  targetCents: z.number().int().positive(),
  monthlyContributionCents: z.number().int().min(0), // 0 = pausada
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  initialCents: z.number().int().min(0).optional(), // "já tenho X guardado"
});

export const updateSinkingFundSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60).optional(),
  targetCents: z.number().int().positive().optional(),
  monthlyContributionCents: z.number().int().min(0).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), // null = limpar
});

export const sinkingFundAmountSchema = z.object({
  id: z.string().min(1),
  amountCents: z.number().int().positive(),
}); // contribute/withdraw

export const deleteSinkingFundSchema = z.object({ id: z.string().min(1) });
