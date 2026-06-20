import type { ScopedPrismaClient } from "../tenant";

const DEFAULTS = [
  { name: "Alimentação", type: "EXPENSE", icon: "🍽️", color: "#ef4444" },
  { name: "Transporte", type: "EXPENSE", icon: "🚗", color: "#f59e0b" },
  { name: "Moradia", type: "EXPENSE", icon: "🏠", color: "#3b82f6" },
  { name: "Contas", type: "EXPENSE", icon: "💡", color: "#8b5cf6" },
  { name: "Saúde", type: "EXPENSE", icon: "🩺", color: "#10b981" },
  { name: "Lazer", type: "EXPENSE", icon: "🎉", color: "#ec4899" },
  { name: "Compras", type: "EXPENSE", icon: "🛍️", color: "#14b8a6" },
  { name: "Educação", type: "EXPENSE", icon: "📚", color: "#6366f1" },
  { name: "Salário", type: "INCOME", icon: "💰", color: "#22c55e" },
  { name: "Outras receitas", type: "INCOME", icon: "➕", color: "#84cc16" },
] as const;

export async function seedDefaultCategories(db: ScopedPrismaClient, _workspaceId: string): Promise<void> {
  await db.category.createMany({ data: DEFAULTS.map((d) => ({ ...d })) }); // workspaceId injetado pela extension
}
