import { formatCents } from "@/lib/money";

export function CashflowCard({ receita, despesa }: { receita: number; despesa: number }) {
  const saldo = receita - despesa;
  const pct = receita > 0 ? Math.min(100, Math.round((despesa / receita) * 100)) : 0;
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-foreground">Fluxo do mês</p>
      <div className="flex justify-between text-sm">
        <span className="text-emerald-600">Receita {formatCents(receita)}</span>
        <span className="text-red-600">Despesa {formatCents(despesa)}</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-red-400" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Saldo do mês: <span className="font-semibold tabular-nums">{formatCents(saldo)}</span> · {pct}% da receita consumida</p>
    </div>
  );
}
