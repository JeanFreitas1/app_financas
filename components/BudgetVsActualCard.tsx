import type { BudgetRow } from "@/lib/data/budgets";
import { summarizeBudgetRow } from "@/lib/domain/budget";
import { formatCents } from "@/lib/money";

export function BudgetVsActualCard({ rows }: { rows: BudgetRow[] }) {
  const budgeted = rows.filter((r) => r.orcadoCents > 0);
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-foreground">Orçado vs realizado</p>
      {budgeted.length === 0 ? (
        <p className="text-sm text-muted-foreground">Defina orçamentos em Mais → Orçamento.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {budgeted.map((r) => {
            const s = summarizeBudgetRow(r);
            return (
              <li key={r.categoryId}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-foreground">{r.icon ? `${r.icon} ` : ""}{r.name}</span>
                  <span className="tabular-nums text-muted-foreground">{formatCents(r.realizadoCents)} / {formatCents(r.orcadoCents)}</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full ${s.status === "over" ? "bg-red-600" : s.status === "warn" ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${s.pct}%` }}
                  />
                </div>
                {(s.status === "over" || s.status === "warn") && (
                  <p className="mt-1 text-xs text-amber-600">
                    {s.status === "over" ? "Estourou o orçamento" : "Projeção ultrapassa o orçamento"}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
