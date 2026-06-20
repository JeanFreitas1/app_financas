import { requireWorkspace } from "@/lib/workspace";
import { listTransactions } from "@/lib/data/transactions";
import { groupByDay } from "@/lib/domain/groupByDay";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { listCategoryTree } from "@/lib/data/categories";
import { TxFilters } from "@/components/TxFilters";
import { TxList } from "@/components/TxList";

interface Props {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}

export default async function LancamentosPage({ searchParams }: Props) {
  const ctx = await requireWorkspace();
  const sp = await searchParams;

  const accountId = typeof sp.accountId === "string" ? sp.accountId : undefined;
  const categoryId = typeof sp.categoryId === "string" ? sp.categoryId : undefined;
  const from = typeof sp.from === "string" ? sp.from : undefined;
  const to = typeof sp.to === "string" ? sp.to : undefined;

  const [transactions, accounts, expenseCategories, incomeCategories] = await Promise.all([
    listTransactions(ctx.workspaceId, { accountId, categoryId, from, to }),
    getAccountsWithBalance(ctx.workspaceId),
    listCategoryTree(ctx.workspaceId, "EXPENSE"),
    listCategoryTree(ctx.workspaceId, "INCOME"),
  ]);

  const groups = groupByDay(transactions);

  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <h1 className="text-xl font-semibold text-gray-900">Lançamentos</h1>

      <TxFilters
        accounts={accounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        current={{ accountId, categoryId, from, to }}
      />

      <TxList groups={groups} />
    </div>
  );
}
