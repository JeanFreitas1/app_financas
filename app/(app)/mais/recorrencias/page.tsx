import { requireWorkspace } from "@/lib/workspace";
import { listRecurringRules } from "@/lib/data/recurring";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { listCategoryTree } from "@/lib/data/categories";
import { RecurringManager } from "@/components/RecurringManager";
import type { CategoryNode } from "@/lib/domain/categoryTree";

function flatten(nodes: CategoryNode[], type: "EXPENSE" | "INCOME"): Array<{ id: string; name: string; type: "EXPENSE" | "INCOME" }> {
  const out: Array<{ id: string; name: string; type: "EXPENSE" | "INCOME" }> = [];
  for (const n of nodes) {
    out.push({ id: n.id, name: n.name, type });
    out.push(...flatten(n.children, type));
  }
  return out;
}

export default async function RecorrenciasPage() {
  const ctx = await requireWorkspace();
  const [rules, accounts, expense, income] = await Promise.all([
    listRecurringRules(ctx.workspaceId),
    getAccountsWithBalance(ctx.workspaceId),
    listCategoryTree(ctx.workspaceId, "EXPENSE"),
    listCategoryTree(ctx.workspaceId, "INCOME"),
  ]);

  const categories = [...flatten(expense, "EXPENSE"), ...flatten(income, "INCOME")];

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Recorrências</h1>
      <RecurringManager
        rules={rules.map((r) => ({
          id: r.id, name: r.name, amountCents: r.amountCents, type: r.type,
          autoPost: r.autoPost, isEstimate: r.isEstimate, frequency: r.frequency, dayOfMonth: r.dayOfMonth,
          account: { name: r.account.name }, category: r.category ? { name: r.category.name } : null,
        }))}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
        categories={categories}
      />
    </div>
  );
}
