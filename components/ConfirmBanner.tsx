"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmPending } from "@/lib/actions/recurring";
import { callAction } from "@/lib/client/callAction";
import { centsToReais, reaisToCents } from "@/lib/money";
import { Valor } from "@/components/Valor";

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
    <div className="bloco">
      <button type="button" onClick={() => setOpenSheet((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-sm font-semibold text-foreground">A confirmar ({items.length})</span>
        <span className="text-xs text-muted-foreground">{openSheet ? "fechar" : "ver"}</span>
      </button>

      {error && <p role="alert" aria-live="assertive" className="mt-2 text-sm text-negative">{error}</p>}

      {openSheet && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-2 rounded-sm bg-muted px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-foreground">{it.description ?? "Lançamento"}</div>
                <div className="text-xs text-muted-foreground">{it.accountName}</div>
              </div>
              {it.isEstimate ? (
                <input
                  className="field w-24"
                  inputMode="numeric"
                  defaultValue={centsToReais(it.amountCents)}
                  onChange={(e) => setEdits((m) => ({ ...m, [it.id]: e.target.value }))}
                  aria-label={`Valor de ${it.description ?? "lançamento"}`}
                />
              ) : (
                <Valor cents={it.amountCents} variante="tab" />
              )}
              <button type="button" disabled={busyId === it.id} onClick={() => confirm(it)} className="btn btn-primary shrink-0 text-2xs">
                {busyId === it.id ? "…" : "Confirmar"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
