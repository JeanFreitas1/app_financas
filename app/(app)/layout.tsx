import { requireWorkspace } from "@/lib/workspace";
import { listWorkspaces } from "@/lib/actions/workspaces";
import { Providers } from "@/components/Providers";
import { QuickAddProvider } from "@/components/QuickAddContext";
import { QuickAddSheet } from "@/components/QuickAddSheet";
import { AppShell } from "@/components/AppShell";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { listCategoryTree } from "@/lib/data/categories";
import type { CategoryNode } from "@/lib/domain/categoryTree";

function flattenTree(nodes: CategoryNode[]): { id: string; name: string; icon: string | null; color: string | null }[] {
  return nodes.flatMap((n) => [
    { id: n.id, name: n.name, icon: n.icon, color: n.color },
    ...flattenTree(n.children),
  ]);
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireWorkspace(); // gate; redireciona se inválido
  const spaces = await listWorkspaces();

  const [rawAccounts, expenseTree, incomeTree] = await Promise.all([
    getAccountsWithBalance(ctx.workspaceId),
    listCategoryTree(ctx.workspaceId, "EXPENSE"),
    listCategoryTree(ctx.workspaceId, "INCOME"),
  ]);

  const accounts = rawAccounts.map((a) => ({ id: a.id, name: a.name, type: a.type }));
  const expenseCategories = flattenTree(expenseTree);
  const incomeCategories = flattenTree(incomeTree);

  return (
    <Providers>
      <QuickAddProvider>
        <AppShell spaces={spaces} activeId={ctx.workspaceId}>
          {children}
        </AppShell>
        <QuickAddSheet
          workspaceId={ctx.workspaceId}
          accounts={accounts}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
        />
      </QuickAddProvider>
    </Providers>
  );
}
