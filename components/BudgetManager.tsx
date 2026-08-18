"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BudgetRow } from "@/lib/data/budgets";
import { formatCents, reaisToCents, centsToReais } from "@/lib/money";
import { summarizeBudgetRow } from "@/lib/domain/budget";
import { setCategoryBudget } from "@/lib/actions/budgets";
import { callAction } from "@/lib/client/callAction";

export function BudgetManager({ rows }: { rows: BudgetRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  async function save(categoryId: string, currentOrcado: number) {
    const raw = drafts[categoryId];
    const cents = raw != null ? reaisToCents(raw) : currentOrcado;
    setBusyId(categoryId);
    setError(null);
    const res = await callAction(() => setCategoryBudget({ categoryId, monthlyBudgetCents: cents }));
    setBusyId(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.refresh();
  }

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Crie categorias de despesa para orçar.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {error && <p role="alert" aria-live="assertive" className="text-xs text-negative">{error}</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const s = summarizeBudgetRow(r);
          return (
            <li key={r.categoryId} className="bloco">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  {r.icon ? `${r.icon} ` : ""}{r.name}
                  {s.status === "over" && r.orcadoCents > 0 && <span className="chip chip-neg ml-1.5">Estourado</span>}
                  {s.status === "warn" && <span className="chip ml-1.5">Projeção acima</span>}
                </span>
                <span className={`tabular font-mono text-xs ${s.status === "over" ? "text-negative" : "text-muted-foreground"}`}>
                  {formatCents(r.realizadoCents)}{r.orcadoCents > 0 ? ` / ${formatCents(r.orcadoCents)}` : ""}
                </span>
              </div>
              {r.orcadoCents > 0 && (
                <div className={`meter mt-2 ${s.status === "over" ? "over" : ""}`}>
                  <span style={{ width: `${s.pct}%` }} />
                </div>
              )}
              <div className="mt-3 flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                  <input
                    inputMode="decimal"
                    aria-label={`Orçamento de ${r.name}`}
                    defaultValue={r.orcadoCents > 0 ? centsToReais(r.orcadoCents) : ""}
                    onChange={(e) => setDrafts((d) => ({ ...d, [r.categoryId]: e.target.value }))}
                    placeholder="0,00"
                    className="field pl-8 font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => save(r.categoryId, r.orcadoCents)}
                  disabled={busyId === r.categoryId}
                  className="btn btn-primary shrink-0"
                >
                  {busyId === r.categoryId ? "Salvando…" : "Salvar"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
