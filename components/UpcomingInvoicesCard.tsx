import { Valor } from "@/components/Valor";

interface Item { id: string; dueDate: Date; cardName: string; month: string; totalCents: number }

const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });

export function UpcomingInvoicesCard({ items }: { items: Item[] }) {
  return (
    <div className="bloco">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Faturas</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura a vencer.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between gap-2 py-[var(--row-y)] text-sm">
              <span className="truncate text-muted-foreground">{DAY.format(it.dueDate)} · {it.cardName} ({it.month})</span>
              <Valor cents={-it.totalCents} variante="tab" sinal="sempre" tom="auto" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
