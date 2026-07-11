import { formatCents } from "@/lib/money";

interface Item { id: string; dueDate: Date; cardName: string; month: string; totalCents: number }

const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });

export function UpcomingInvoicesCard({ items }: { items: Item[] }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-foreground">Próximas faturas</p>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura a vencer.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between py-2 text-sm">
              <span className="text-muted-foreground">{DAY.format(it.dueDate)} · {it.cardName} ({it.month})</span>
              <span className="font-medium tabular-nums text-red-600">−{formatCents(it.totalCents)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
