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
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Categorias</h1>
      <CategoryManager expenseTree={expenseTree} incomeTree={incomeTree} />
    </div>
  );
}
