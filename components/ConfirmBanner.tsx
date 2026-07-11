"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmPending } from "@/lib/actions/recurring";
import { callAction } from "@/lib/client/callAction";
import { formatCents, centsToReais, reaisToCents } from "@/lib/money";

interface Item {
  id: string;
  date: Date;
  description: string | null;
  accountName: string;
  type: "EXPENSE" | "INCOME" | "TRANSFER";
  transferDirection: "IN" | "OUT" | null;
  amountCents: number;
  isEstimate: boolean;
}

interface Props {
  items: Item[];
}

export function ConfirmBanner({ items }: Props) {
  const router = useRouter();
  const [openSheet, setOpenSheet] = useState(true);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) return null;

  async function confirm(item: Item) {
    setError(null);
    setBusyId(item.id);
    const raw = edits[item.id];
    const finalAmountCents = item.isEstimate && raw ? reaisToCents(raw) : undefined;
    const res = await callAction(() => confirmPending({ id: item.id, finalAmountCents }));
    setBusyId(null);
    if (!res.ok) { setError(res.error.message); return; }
    router.refresh();
  }

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
      <button type="button" onClick={() => setOpenSheet((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-sm font-semibold text-amber-800">⚠ A confirmar ({items.length})</span>
        <span className="text-xs text-amber-700">{openSheet ? "fechar" : "ver"}</span>
      </button>

      {error && <p role="alert" aria-live="assertive" className="mt-2 text-sm text-red-700">{error}</p>}

      {openSheet && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-2 rounded-lg bg-card px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-foreground">{it.description ?? "Lançamento"}</div>
                <div className="text-xs text-muted-foreground">{it.accountName}</div>
              </div>
              {it.isEstimate ? (
                <input
                  className="w-24 rounded border border-border px-2 py-1 text-sm"
                  inputMode="numeric"
                  defaultValue={centsToReais(it.amountCents)}
                  onChange={(e) => setEdits((m) => ({ ...m, [it.id]: e.target.value }))}
                  aria-label={`Valor de ${it.description ?? "lançamento"}`}
                />
              ) : (
                <span className="text-sm font-semibold tabular-nums">{formatCents(it.amountCents)}</span>
              )}
              <button type="button" disabled={busyId === it.id} onClick={() => confirm(it)} className="shrink-0 rounded bg-amber-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">
                {busyId === it.id ? "…" : "Confirmar"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
