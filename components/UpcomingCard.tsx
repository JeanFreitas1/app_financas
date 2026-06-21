import { formatCents } from "@/lib/money";

interface Item { id: string; date: Date; description: string | null; accountName: string; type: "EXPENSE" | "INCOME" | "TRANSFER"; amountCents: number }

const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });

export function UpcomingCard({ items }: { items: Item[] }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Próximas contas (30 dias)</p>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500">Nada a vencer nos próximos 30 dias.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between py-2 text-sm">
              <span className="text-gray-600">{DAY.format(it.date)} · {it.description ?? "Lançamento"}</span>
              <span className={`tabular-nums font-medium ${it.type === "INCOME" ? "text-emerald-600" : "text-red-600"}`}>
                {it.type === "INCOME" ? "+" : "−"}{formatCents(it.amountCents)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
