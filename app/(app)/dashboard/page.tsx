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
import { ConfirmBanner } from "@/components/ConfirmBanner";
import { getUpcomingInvoices } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { ensureSinkingFundContributions } from "@/lib/sinkingFund/generate";
import { UpcomingInvoicesCard } from "@/components/UpcomingInvoicesCard";
import { getBudgetOverview, getCategoryMonthlySpend } from "@/lib/data/budgets";
import { BudgetVsActualCard } from "@/components/BudgetVsActualCard";
import { CategoryOverTimeCard } from "@/components/CategoryOverTimeCard";
import { SectionRule } from "@/components/SectionRule";

export default async function DashboardPage() {
  const ctx = await requireWorkspace();
  await generateDueOccurrences(ctx.workspaceId);
  await matureCardInvoices(ctx.workspaceId);
  await ensureSinkingFundContributions(ctx.workspaceId);

  const [balance, projection, cashflow, spend, upcoming, pending, upcomingInvoices, budgetRows, categoryMonthly] = await Promise.all([
    getBalanceWithForecast(ctx.workspaceId),
    getProjection(ctx.workspaceId),
    getCashflow(ctx.workspaceId),
    getCategorySpend(ctx.workspaceId),
    getUpcoming(ctx.workspaceId),
    getPendingToConfirm(ctx.workspaceId),
    getUpcomingInvoices(ctx.workspaceId),
    getBudgetOverview(ctx.workspaceId),
    getCategoryMonthlySpend(ctx.workspaceId),
  ]);

  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Painel</h1>

      <ConfirmBanner items={pending} />

      <BalanceCard consolidado={balance.consolidado} disponivel={balance.disponivel} previstoFimMes={balance.previstoFimMes} />

      <section>
        <SectionRule>Fluxo</SectionRule>
        <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
          <ProjectionChart points={projection} />
          <CashflowCard receita={cashflow.receita} despesa={cashflow.despesa} />
        </div>
      </section>

      <section>
        <SectionRule>Para onde vai o dinheiro</SectionRule>
        <div className="grid gap-3 md:grid-cols-3">
          <CategoryDonut rows={spend} />
          <BudgetVsActualCard rows={budgetRows} />
          <CategoryOverTimeCard points={categoryMonthly} />
        </div>
      </section>

      <section>
        <SectionRule>A vencer</SectionRule>
        <div className="grid gap-3 md:grid-cols-2">
          <UpcomingCard items={upcoming} />
          <UpcomingInvoicesCard items={upcomingInvoices} />
        </div>
      </section>
    </div>
  );
}
