import { Valor } from "@/components/Valor";

interface BalanceCardProps {
  consolidado: number;
  disponivel: number;
  previstoFimMes: number;
}

/**
 * Faixa, não card: sem moldura, sem gradiente. Fio vertical separa os três
 * indicadores a partir de sm; o contraste é de escala (rótulo 9px × número 36px).
 */
export function BalanceCard({ consolidado, disponivel, previstoFimMes }: BalanceCardProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1.5fr_1fr_1fr] sm:gap-0">
      <div>
        <span className="mlabel mb-1.5 block">Disponível</span>
        <Valor cents={disponivel} variante="hero" />
        <p className="mt-1 text-xs text-muted-foreground">após faturas e caixinhas</p>
      </div>
      <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
        <span className="mlabel mb-1.5 block">Consolidado</span>
        <Valor cents={consolidado} variante="kpi" />
      </div>
      <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
        <span className="mlabel mb-1.5 block">Previsto fim do mês</span>
        <Valor cents={previstoFimMes} variante="kpi" tom="auto" />
      </div>
    </div>
  );
}
