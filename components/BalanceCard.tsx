import { Valor } from "@/components/Valor";

interface BalanceCardProps {
  consolidado: number;
  disponivel: number;
  previstoFimMes: number;
}

/**
 * O bloco de abertura do painel: três indicadores separados por fio, o Disponível
 * em escala de destaque. O contraste é de escala e cor, não de moldura.
 */
export function BalanceCard({ consolidado, disponivel, previstoFimMes }: BalanceCardProps) {
  return (
    <div className="bloco grid gap-5 sm:grid-cols-[1.4fr_1fr_1fr] sm:gap-0">
      <div>
        <span className="mlabel mb-2 block">Disponível</span>
        <Valor cents={disponivel} variante="hero" />
        <p className="mt-1.5 text-xs text-muted-foreground">após faturas e caixinhas</p>
      </div>
      <div className="sm:border-l sm:border-border sm:pl-6">
        <span className="mlabel mb-2 block">Consolidado</span>
        <Valor cents={consolidado} variante="kpi" />
      </div>
      <div className="sm:border-l sm:border-border sm:pl-6">
        <span className="mlabel mb-2 block">Previsto fim do mês</span>
        <Valor cents={previstoFimMes} variante="kpi" tom="auto" />
      </div>
    </div>
  );
}
