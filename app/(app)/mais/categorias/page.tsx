import { requireWorkspace } from "@/lib/workspace";
import { listCategoryTree } from "@/lib/data/categories";
import { CategoryManager } from "@/components/CategoryManager";

export default async function CategoriasPage() {
  const ctx = await requireWorkspace();
  const [expenseTree, incomeTree] = await Promise.all([
    listCategoryTree(ctx.workspaceId, "EXPENSE"),
    listCategoryTree(ctx.workspaceId, "INCOME"),
  ]);

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Categorias</h1>
      <CategoryManager expenseTree={expenseTree} incomeTree={incomeTree} />
    </div>
  );
}
