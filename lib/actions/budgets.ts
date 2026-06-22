"use server";
import { defineAction } from "./defineAction";
import { setCategoryBudgetSchema } from "../validation/budgets";

export const setCategoryBudget = defineAction(setCategoryBudgetSchema, async (db, _ctx, input) => {
  const cat = await db.category.findUnique({ where: { id: input.categoryId } }); // RLS escopa
  if (!cat) throw new Error("Categoria não encontrada");
  if (cat.type !== "EXPENSE") throw new Error("Só categorias de despesa têm orçamento");
  return db.category.update({
    where: { id: input.categoryId },
    data: { monthlyBudgetCents: input.monthlyBudgetCents === 0 ? null : input.monthlyBudgetCents },
  });
});
