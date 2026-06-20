import { formatCents } from "@/lib/money";

interface BalanceCardProps {
  consolidado: number;
  disponivel: number;
}

export function BalanceCard({ consolidado, disponivel }: BalanceCardProps) {
  return (
    <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 p-6 text-white shadow-lg">
      <p className="text-sm font-medium text-blue-100">Saldo consolidado</p>
      <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight">
        {formatCents(consolidado)}
      </p>
      <div className="mt-4 border-t border-blue-500/50 pt-4">
        <p className="text-xs font-medium text-blue-200">Disponível</p>
        <p className="mt-0.5 text-xl font-semibold tabular-nums">
          {formatCents(disponivel)}
        </p>
      </div>
    </div>
  );
}
