import { z } from "zod";

export const setCategoryBudgetSchema = z.object({
  categoryId: z.string().min(1),
  monthlyBudgetCents: z.number().int().min(0), // 0 = remover orçamento
});
