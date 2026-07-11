import { requireWorkspace } from "@/lib/workspace";
import { generateDueOccurrences } from "@/lib/recurrence/generate";
import { getBudgetOverview } from "@/lib/data/budgets";
import { BudgetManager } from "@/components/BudgetManager";

export default async function OrcamentoPage() {
  const ctx = await requireWorkspace();
  await generateDueOccurrences(ctx.workspaceId); // materializa PENDING p/ refletir no projetado
  const rows = await getBudgetOverview(ctx.workspaceId);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-foreground">Orçamento</h1>
      <BudgetManager rows={rows} />
    </div>
  );
}
