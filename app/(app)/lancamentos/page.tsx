import { Suspense } from "react";
import type { TxStatus } from "@prisma/client";
import { requireWorkspace } from "@/lib/workspace";
import { generateDueOccurrences } from "@/lib/recurrence/generate";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { listTransactions } from "@/lib/data/transactions";
import { groupByDay } from "@/lib/domain/groupByDay";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { listCategoryTree } from "@/lib/data/categories";
import { getPendingToConfirm } from "@/lib/data/projection";
import { TxFilters } from "@/components/TxFilters";
import { TxList } from "@/components/TxList";
import { ConfirmBanner } from "@/components/ConfirmBanner";

interface Props {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}

export default async function LancamentosPage({ searchParams }: Props) {
  const ctx = await requireWorkspace();
  await generateDueOccurrences(ctx.workspaceId);
  await matureCardInvoices(ctx.workspaceId);
  const sp = await searchParams;

  const accountId = typeof sp.accountId === "string" ? sp.accountId : undefined;
  const categoryId = typeof sp.categoryId === "string" ? sp.categoryId : undefined;
  const from = typeof sp.from === "string" ? sp.from : undefined;
  const to = typeof sp.to === "string" ? sp.to : undefined;
  const statusParam = typeof sp.status === "string" ? sp.status : "CLEARED";
  const VALID_STATUS = new Set<TxStatus>(["PENDING", "CLEARED"]);
  const status: TxStatus | undefined =
    statusParam === "ALL"
      ? undefined
      : VALID_STATUS.has(statusParam as TxStatus)
        ? (statusParam as TxStatus)
        : "CLEARED";

  const [transactions, accounts, expenseCategories, incomeCategories, pending] = await Promise.all([
    listTransactions(ctx.workspaceId, { accountId, categoryId, from, to, status }),
    getAccountsWithBalance(ctx.workspaceId),
    listCategoryTree(ctx.workspaceId, "EXPENSE"),
    listCategoryTree(ctx.workspaceId, "INCOME"),
    getPendingToConfirm(ctx.workspaceId),
  ]);

  const groups = groupByDay(transactions);

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Lançamentos</h1>

      <ConfirmBanner items={pending} />

      <Suspense fallback={null}>
        <TxFilters
          accounts={accounts}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          current={{ accountId, categoryId, from, to, status: statusParam }}
        />
      </Suspense>

      <TxList groups={groups} />
    </div>
  );
}
