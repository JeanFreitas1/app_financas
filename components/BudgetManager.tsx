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
      {error && (
        <p role="alert" aria-live="assertive" className="text-xs text-red-600">{error}</p>
      )}
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const s = summarizeBudgetRow(r);
          return (
            <li key={r.categoryId} className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">{r.icon ? `${r.icon} ` : ""}{r.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {formatCents(r.realizadoCents)}{r.orcadoCents > 0 ? ` / ${formatCents(r.orcadoCents)}` : ""}
                </span>
              </div>
              {r.orcadoCents > 0 && (
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full ${s.status === "over" ? "bg-red-600" : s.status === "warn" ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${s.pct}%` }}
                  />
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
                    className="w-full rounded-lg border border-border py-1.5 pl-8 pr-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => save(r.categoryId, r.orcadoCents)}
                  disabled={busyId === r.categoryId}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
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
