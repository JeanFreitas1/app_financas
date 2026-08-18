import type { BudgetRow } from "@/lib/data/budgets";
import { summarizeBudgetRow } from "@/lib/domain/budget";
import { formatCents } from "@/lib/money";

export function BudgetVsActualCard({ rows }: { rows: BudgetRow[] }) {
  const budgeted = rows.filter((r) => r.orcadoCents > 0);
  return (
    <div className="bloco">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Orçado × gasto</h3>
      {budgeted.length === 0 ? (
        <p className="text-sm text-muted-foreground">Defina orçamentos em Mais → Orçamento.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {budgeted.map((r) => {
            const s = summarizeBudgetRow(r);
            return (
              <li key={r.categoryId}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-foreground">
                    {r.icon ? `${r.icon} ` : ""}{r.name}
                    {s.status === "over" && <span className="chip chip-neg ml-1.5">Estourado</span>}
                    {s.status === "warn" && <span className="chip ml-1.5">Projeção acima</span>}
                  </span>
                  <span className={`tabular font-mono text-sm font-medium ${s.status === "over" ? "text-negative" : ""}`}>
                    {formatCents(r.realizadoCents)} / {formatCents(r.orcadoCents)}
                  </span>
                </div>
                <div className={`meter ${s.status === "over" ? "over" : ""}`}>
                  <span style={{ width: `${s.pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
