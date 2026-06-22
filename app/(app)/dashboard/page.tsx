import { requireWorkspace } from "@/lib/workspace";
import { generateDueOccurrences } from "@/lib/recurrence/generate";
import {
  getBalanceWithForecast, getProjection, getCashflow, getCategorySpend, getUpcoming, getPendingToConfirm,
} from "@/lib/data/projection";
import { BalanceCard } from "@/components/BalanceCard";
import { ProjectionChart } from "@/components/ProjectionChart";
import { CashflowCard } from "@/components/CashflowCard";
import { CategoryDonut } from "@/components/CategoryDonut";
import { UpcomingCard } from "@/components/UpcomingCard";
import { PlaceholderCard } from "@/components/PlaceholderCard";
import { ConfirmBanner } from "@/components/ConfirmBanner";
import { getUpcomingInvoices } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { UpcomingInvoicesCard } from "@/components/UpcomingInvoicesCard";

export default async function DashboardPage() {
  const ctx = await requireWorkspace();
  await generateDueOccurrences(ctx.workspaceId);
  await matureCardInvoices(ctx.workspaceId);

  const [balance, projection, cashflow, spend, upcoming, pending, upcomingInvoices] = await Promise.all([
    getBalanceWithForecast(ctx.workspaceId),
    getProjection(ctx.workspaceId),
    getCashflow(ctx.workspaceId),
    getCategorySpend(ctx.workspaceId),
    getUpcoming(ctx.workspaceId),
    getPendingToConfirm(ctx.workspaceId),
    getUpcomingInvoices(ctx.workspaceId),
  ]);

  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <h1 className="text-xl font-semibold text-gray-900">Painel</h1>

      <ConfirmBanner items={pending} />

      <BalanceCard consolidado={balance.consolidado} disponivel={balance.disponivel} previstoFimMes={balance.previstoFimMes} />
      <ProjectionChart points={projection} />
      <CashflowCard receita={cashflow.receita} despesa={cashflow.despesa} />
      <CategoryDonut rows={spend} />
      <UpcomingCard items={upcoming} />
      <UpcomingInvoicesCard items={upcomingInvoices} />

      <PlaceholderCard title="Orçado vs realizado" phase="Fase 4" />
      <PlaceholderCard title="Categoria no tempo" phase="Fase 4" />
    </div>
  );
}
