"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SinkingFundEntry } from "@prisma/client";
import type { SinkingFundWithBalance } from "@/lib/data/sinkingFunds";
import { formatCents, reaisToCents, centsToReais } from "@/lib/money";
import { summarizeSinkingFund } from "@/lib/domain/sinkingFund";
import {
  createSinkingFund,
  updateSinkingFund,
  deleteSinkingFund,
  contributeSinkingFund,
  withdrawSinkingFund,
} from "@/lib/actions/sinkingFunds";
import { callAction } from "@/lib/client/callAction";

interface Props {
  funds: SinkingFundWithBalance[];
  entriesByFund: Record<string, SinkingFundEntry[]>;
}

const KIND_LABEL: Record<SinkingFundEntry["kind"], string> = {
  AUTO: "Automática",
  CONTRIBUTION: "Aporte",
  WITHDRAWAL: "Resgate",
};

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-07" -> "jul/2026" (mês de competência da AUTO — não o createdAt da materialização). */
function monthKeyLabel(mk: string): string {
  const [y, m] = mk.split("-").map(Number);
  return `${MESES[m - 1]}/${y}`;
}

function dayMonthSP(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(d));
}

function fullDateSP(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(d));
}

/** Date -> "YYYY-MM-DD" no fuso SP (preencher <input type="date"> na edição). */
function isoDaySP(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(d));
}

export function SinkingFundManager({ funds, entriesByFund }: Props) {
  const router = useRouter();
  const [sheet, setSheet] = useState<{ mode: "create" } | { mode: "edit"; fund: SinkingFundWithBalance } | null>(null);
  const [extratoId, setExtratoId] = useState<string | null>(null);
  const [move, setMove] = useState<{ fundId: string; kind: "contribute" | "withdraw" } | null>(null);
  const [moveValue, setMoveValue] = useState("");
  const [moveError, setMoveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitMove() {
    if (!move) return;
    setBusy(true);
    setMoveError(null);
    const action = move.kind === "contribute" ? contributeSinkingFund : withdrawSinkingFund;
    const res = await callAction(() => action({ id: move.fundId, amountCents: reaisToCents(moveValue) }));
    setBusy(false);
    if (!res.ok) {
      setMoveError(res.error.message);
      return;
    }
    setMove(null);
    setMoveValue("");
    router.refresh();
  }

  async function remove(fund: SinkingFundWithBalance) {
    if (!confirm(`Excluir a caixinha "${fund.name}"? O extrato some e a reserva volta pro disponível.`)) return;
    const res = await callAction(() => deleteSinkingFund({ id: fund.id }));
    if (!res.ok) { alert(res.error.message); return; }
    router.refresh();
  }

  const extratoFund = funds.find((f) => f.id === extratoId) ?? null;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setSheet({ mode: "create" })}
        className="rounded-lg bg-foreground px-4 py-2 text-sm font-semibold text-background"
      >
        + Nova caixinha
      </button>

      {funds.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          Crie sua primeira caixinha para reservar dinheiro para custos como IPVA e seguro.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {funds.map((f) => {
            const s = summarizeSinkingFund({
              targetCents: f.targetCents,
              currentCents: f.currentCents,
              monthlyCents: f.monthlyContributionCents,
            });
            const isMoving = move?.fundId === f.id;
            return (
              <li key={f.id} className="rounded-xl border border-border bg-card p-4 shadow-sm">
                <button type="button" onClick={() => setExtratoId(f.id)} aria-label={`Extrato de ${f.name}`} className="block w-full text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{f.name}</span>
                    {s.status !== "em-andamento" && (
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${s.status === "completa" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                        {s.status}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-blue-600" style={{ width: `${s.pct}%` }} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span className="tabular-nums">{formatCents(f.currentCents)} / {formatCents(f.targetCents)}</span>
                    <span className="tabular-nums">
                      {formatCents(f.monthlyContributionCents)}/mês{f.dueDate ? ` · até ${fullDateSP(f.dueDate)}` : ""}
                    </span>
                  </div>
                </button>

                {isMoving && move ? (
                  <div className="mt-3 space-y-2">
                    {moveError && (
                      <p role="alert" aria-live="polite" className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">{moveError}</p>
                    )}
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                        <input
                          inputMode="decimal"
                          aria-label={`Valor do ${move.kind === "contribute" ? "aporte" : "resgate"}`}
                          value={moveValue}
                          onChange={(e) => setMoveValue(e.target.value)}
                          placeholder="0,00"
                          className="w-full rounded-lg border border-border py-1.5 pl-8 pr-2 text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={submitMove}
                        disabled={busy}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {busy ? "…" : move.kind === "contribute" ? "Aportar" : "Resgatar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setMove(null); setMoveValue(""); setMoveError(null); }}
                        className="text-xs text-muted-foreground"
                      >
                        cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-4 text-xs">
                    <button type="button" className="font-semibold text-blue-600"
                      onClick={() => { setMove({ fundId: f.id, kind: "contribute" }); setMoveValue(""); setMoveError(null); }}>
                      Contribuir
                    </button>
                    <button type="button" className="font-semibold text-blue-600"
                      onClick={() => { setMove({ fundId: f.id, kind: "withdraw" }); setMoveValue(""); setMoveError(null); }}>
                      Resgatar
                    </button>
                    <span className="flex-1" />
                    <button type="button" className="text-muted-foreground underline" onClick={() => setSheet({ mode: "edit", fund: f })}>
                      editar
                    </button>
                    <button type="button" className="text-red-600 underline" aria-label={`Excluir ${f.name}`} onClick={() => remove(f)}>
                      excluir
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {sheet && (
        <SinkingFundFormSheet key={sheet.mode === "edit" ? sheet.fund.id : "create"} sheet={sheet} onClose={() => setSheet(null)} />
      )}

      {extratoFund && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setExtratoId(null)} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Extrato de ${extratoFund.name}`}
            className="fixed bottom-0 left-0 right-0 z-50 max-h-[70vh] overflow-y-auto rounded-t-2xl bg-card p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Extrato — {extratoFund.name}</h2>
              <button type="button" onClick={() => setExtratoId(null)} className="text-sm text-muted-foreground" aria-label="Fechar extrato">
                fechar
              </button>
            </div>
            {(entriesByFund[extratoFund.id] ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma movimentação ainda.</p>
            ) : (
              <ul className="divide-y divide-border">
                {(entriesByFund[extratoFund.id] ?? []).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-16 shrink-0 text-xs text-muted-foreground">
                      {e.kind === "AUTO" && e.monthKey ? monthKeyLabel(e.monthKey) : dayMonthSP(e.createdAt)}
                    </span>
                    <span className="flex-1">{KIND_LABEL[e.kind]}</span>
                    <span className={`font-semibold tabular-nums ${e.kind === "WITHDRAWAL" ? "text-red-600" : "text-emerald-600"}`}>
                      {`${e.kind === "WITHDRAWAL" ? "−" : "+"}${formatCents(e.amountCents)}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SinkingFundFormSheet({
  sheet,
  onClose,
}: {
  sheet: { mode: "create" } | { mode: "edit"; fund: SinkingFundWithBalance };
  onClose: () => void;
}) {
  const router = useRouter();
  const isEdit = sheet.mode === "edit";
  const fund = isEdit ? sheet.fund : null;

  const [name, setName] = useState(fund?.name ?? "");
  const [target, setTarget] = useState(fund ? centsToReais(fund.targetCents) : "");
  const [monthly, setMonthly] = useState(fund ? centsToReais(fund.monthlyContributionCents) : "");
  const [dueDate, setDueDate] = useState(fund?.dueDate ? isoDaySP(fund.dueDate) : "");
  const [initial, setInitial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const res = isEdit && fund
      ? await callAction(() => updateSinkingFund({
          id: fund.id,
          name: name.trim(),
          targetCents: reaisToCents(target),
          monthlyContributionCents: reaisToCents(monthly), // 0 pausa a automática
          dueDate: dueDate || null,
        }))
      : await callAction(() => createSinkingFund({
          name: name.trim(),
          targetCents: reaisToCents(target),
          monthlyContributionCents: reaisToCents(monthly),
          dueDate: dueDate || undefined,
          initialCents: initial ? reaisToCents(initial) : undefined,
        }));
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Editar caixinha" : "Nova caixinha"}
        className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl bg-card p-6 shadow-xl"
      >
        <h2 className="mb-4 text-lg font-semibold">{isEdit ? "Editar caixinha" : "Nova caixinha"}</h2>
        {error && (
          <p role="alert" aria-live="polite" className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}
        <div className="flex flex-col gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-foreground">Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: IPVA"
              className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-foreground">Meta (R$)</span>
            <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="1.200,00"
              className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-foreground">Contribuição mensal (R$) — 0 pausa</span>
            <input inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="100,00"
              className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-foreground">Data-alvo (opcional)</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          </label>
          {!isEdit && (
            <label className="text-sm">
              <span className="mb-1 block font-medium text-foreground">Já tenho guardado (R$, opcional)</span>
              <input inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="0,00"
                className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
            </label>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="mt-1 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Salvando…" : isEdit ? "Salvar alterações" : "Criar caixinha"}
          </button>
        </div>
      </div>
    </>
  );
}
