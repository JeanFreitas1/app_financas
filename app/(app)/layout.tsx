import { requireWorkspace } from "@/lib/workspace";
import { listWorkspaces, switchWorkspace } from "@/lib/actions/workspaces";
import { Providers } from "@/components/Providers";
import { QuickAddProvider } from "@/components/QuickAddContext";
import { BottomNav } from "@/components/BottomNav";
import { QuickAddSheet } from "@/components/QuickAddSheet";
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
        <div className="min-h-dvh flex flex-col">
          <header className="flex select-none items-center gap-2 border-b border-border p-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            <form action={async (fd: FormData) => { "use server"; await switchWorkspace(String(fd.get("ws"))); }}>
              <select name="ws" defaultValue={ctx.workspaceId} className="rounded border px-2 py-1 text-sm">
                {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button className="ml-2 text-sm underline">trocar</button>
            </form>
          </header>
          <main className="flex-1 p-4 pb-[calc(5rem+env(safe-area-inset-bottom))]">{children}</main>
          <BottomNav />
          <QuickAddSheet
            workspaceId={ctx.workspaceId}
            accounts={accounts}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
          />
        </div>
      </QuickAddProvider>
    </Providers>
  );
}
