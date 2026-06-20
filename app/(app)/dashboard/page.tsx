import { requireWorkspace } from "@/lib/workspace";
import { getConsolidatedBalance } from "@/lib/data/accounts";
import { listTransactions } from "@/lib/data/transactions";
import { groupByDay } from "@/lib/domain/groupByDay";
import { BalanceCard } from "@/components/BalanceCard";
import { TxList } from "@/components/TxList";

export default async function DashboardPage() {
  const ctx = await requireWorkspace();

  const [balance, allTransactions] = await Promise.all([
    getConsolidatedBalance(ctx.workspaceId),
    listTransactions(ctx.workspaceId, {}),
  ]);

  const recent = allTransactions.slice(0, 10);
  const groups = groupByDay(recent);

  return (
    <div className="flex flex-col gap-6 px-4 py-4">
      <h1 className="text-xl font-semibold text-gray-900">Painel</h1>

      <BalanceCard
        consolidado={balance.consolidado}
        disponivel={balance.disponivel}
      />

      <section>
        <h2 className="mb-3 text-base font-semibold text-gray-800">
          Últimos lançamentos
        </h2>
        {recent.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-10 text-center text-sm text-gray-500 shadow-sm">
            Nenhum lançamento ainda.
          </div>
        ) : (
          <TxList groups={groups} />
        )}
      </section>
    </div>
  );
}
