import { formatCents } from "@/lib/money";

interface BalanceCardProps {
  consolidado: number;
  disponivel: number;
  previstoFimMes: number;
}

export function BalanceCard({ consolidado, disponivel, previstoFimMes }: BalanceCardProps) {
  return (
    <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 p-6 text-white shadow-lg">
      <p className="text-sm font-medium text-blue-100">Saldo consolidado</p>
      <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight">{formatCents(consolidado)}</p>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-blue-500/50 pt-4">
        <div>
          <p className="text-xs font-medium text-blue-200">Previsto fim do mês</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums">{formatCents(previstoFimMes)}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-blue-200">Disponível</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums">{formatCents(disponivel)}</p>
          <p className="mt-0.5 text-[10px] text-blue-200/80">após faturas e caixinhas</p>
        </div>
      </div>
    </div>
  );
}
