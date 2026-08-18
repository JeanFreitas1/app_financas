import { Valor } from "@/components/Valor";

export function CashflowCard({ receita, despesa }: { receita: number; despesa: number }) {
  const saldo = receita - despesa;
  const pct = receita > 0 ? Math.min(100, Math.round((despesa / receita) * 100)) : 0;
  return (
    <div className="bloco">
      <h3 className="mb-3 text-sm font-semibold text-foreground">Entradas e saídas</h3>
      <div className="flex gap-6">
        <div>
          <span className="mlabel mb-1 block">Entrada</span>
          <Valor cents={receita} variante="kpi" sinal="sempre" tom="auto" />
        </div>
        <div>
          <span className="mlabel mb-1 block">Saída</span>
          <Valor cents={-despesa} variante="kpi" sinal="sempre" tom="auto" />
        </div>
      </div>
      <div className="meter mt-3">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Saldo do mês <Valor cents={saldo} variante="tab" sinal="sempre" /> · {pct}% da receita consumida
      </p>
    </div>
  );
}
