"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createRecurringRule, deleteRecurringRule } from "@/lib/actions/recurring";
import { callAction } from "@/lib/client/callAction";
import { reaisToCents } from "@/lib/money";
import { Valor } from "@/components/Valor";

type Kind = "AUTOMATICA" | "FIXA_CONFIRMO" | "ESTIMATIVA";
type Freq = "WEEKLY" | "MONTHLY" | "YEARLY";

interface AccountOpt { id: string; name: string }
interface CatOpt { id: string; name: string; type: "EXPENSE" | "INCOME" }
interface RuleRow {
  id: string; name: string; amountCents: number; type: "EXPENSE" | "INCOME" | "TRANSFER";
  autoPost: boolean; isEstimate: boolean; frequency: Freq; dayOfMonth: number | null;
  account: { name: string }; category: { name: string } | null;
}

interface Props {
  rules: RuleRow[];
  accounts: AccountOpt[];
  categories: CatOpt[];
}

const KIND_LABEL: Record<Kind, string> = {
  AUTOMATICA: "Automática",
  FIXA_CONFIRMO: "Fixa, confirmo",
  ESTIMATIVA: "Estimativa",
};

function kindOf(r: RuleRow): Kind {
  if (r.autoPost) return "AUTOMATICA";
  return r.isEstimate ? "ESTIMATIVA" : "FIXA_CONFIRMO";
}

function todaySP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export function RecurringManager({ rules, accounts, categories }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [type, setType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [kind, setKind] = useState<Kind>("FIXA_CONFIRMO");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [frequency, setFrequency] = useState<Freq>("MONTHLY");
  const [dayOfMonth, setDayOfMonth] = useState("10");
  const [startDate, setStartDate] = useState(todaySP());

  const cats = categories.filter((c) => c.type === type);

  async function submit() {
    setError(null);
    setBusy(true);
    const amountCents = reaisToCents(amount);
    const res = await callAction(() => createRecurringRule({
      name: name.trim(),
      accountId,
      categoryId: categoryId || undefined,
      type,
      amountCents,
      kind,
      frequency,
      dayOfMonth: frequency === "WEEKLY" ? undefined : parseInt(dayOfMonth, 10),
      startDate,
    }));
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setOpen(false);
    setName("");
    setAmount("");
    router.refresh();
  }

  async function remove(id: string) {
    if (!confirm("Excluir esta recorrência? As ocorrências futuras pendentes somem; o histórico é mantido.")) return;
    const res = await callAction(() => deleteRecurringRule({ id }));
    if (!res.ok) { alert(res.error.message); return; }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn btn-primary"
      >
        {open ? "Cancelar" : "+ Nova recorrência"}
      </button>

      {open && (
        <div className="bloco space-y-3">
          {error && (
            <p role="alert" aria-live="polite" className="rounded-sm border border-negative px-3 py-2 text-sm text-negative">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            {(["EXPENSE", "INCOME"] as const).map((t) => (
              <button key={t} type="button" onClick={() => { setType(t); setCategoryId(""); }}
                className={`flex-1 rounded-md py-2 text-sm font-semibold ${type === t ? (t === "EXPENSE" ? "bg-negative text-background" : "bg-positive text-background") : "bg-muted text-muted-foreground"}`}>
                {t === "EXPENSE" ? "Despesa" : "Receita"}
              </button>
            ))}
          </div>

          <fieldset className="space-y-1">
            <legend className="text-xs font-medium text-muted-foreground">Tipo de recorrência</legend>
            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
                {KIND_LABEL[k]}
              </label>
            ))}
          </fieldset>

          <input className="field" placeholder="Nome (ex: Aluguel)" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="field" inputMode="decimal" placeholder="Valor (R$) ex: 1234,56" value={amount} onChange={(e) => setAmount(e.target.value)} />

          <select className="field" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>

          <select className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          <div className="flex gap-2">
            <select className="field flex-1" value={frequency} onChange={(e) => setFrequency(e.target.value as Freq)}>
              <option value="WEEKLY">Semanal</option>
              <option value="MONTHLY">Mensal</option>
              <option value="YEARLY">Anual</option>
            </select>
            {frequency !== "WEEKLY" && (
              <input className="field w-24" inputMode="numeric" placeholder="Dia" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)} aria-label="Dia do mês" />
            )}
          </div>

          <input type="date" className="field" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="Início" />

          <button type="button" onClick={submit} disabled={busy} className="btn btn-primary w-full py-2.5">
            {busy ? "Salvando…" : "Salvar recorrência"}
          </button>
        </div>
      )}

      {rules.length === 0 ? (
        <p className="rounded-md border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">Nenhuma recorrência ainda.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead className="max-md:hidden">
            <tr className="border-b border-border">
              <th scope="col" className="mlabel pb-1.5 text-left">Nome</th>
              <th scope="col" className="mlabel pb-1.5 text-left">Regra</th>
              <th scope="col" className="mlabel pb-1.5 text-right">Valor</th>
              <th scope="col" className="mlabel pb-1.5 text-right">Ação</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className="border-b border-border align-baseline last:border-0">
                <td className="py-[var(--row-y)] pr-3 text-sm font-medium text-foreground">{r.name}</td>
                <td className="hidden py-[var(--row-y)] pr-3 text-xs text-muted-foreground md:table-cell">
                  {KIND_LABEL[kindOf(r)]} · {r.frequency === "WEEKLY" ? "Semanal" : r.frequency === "MONTHLY" ? `Mensal (dia ${r.dayOfMonth})` : `Anual (dia ${r.dayOfMonth})`} · {r.account.name}
                </td>
                <td className="py-[var(--row-y)] pr-3 text-right">
                  <Valor cents={r.type === "INCOME" ? r.amountCents : -r.amountCents} variante="tab" sinal="sempre" tom="auto" />
                </td>
                <td className="py-[var(--row-y)] text-right">
                  <button type="button" onClick={() => remove(r.id)} aria-label={`Excluir ${r.name}`} className="btn btn-danger">
                    excluir
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
