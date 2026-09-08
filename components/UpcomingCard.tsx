import { Valor } from "@/components/Valor";
import { formatDiaMes } from "@/lib/date";

interface Item { id: string; date: Date; description: string | null; accountName: string; type: "EXPENSE" | "INCOME" | "TRANSFER"; amountCents: number }

export function UpcomingCard({ items }: { items: Item[] }) {
  return (
    <div className="bloco">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Lançamentos futuros</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada a vencer nos próximos 30 dias.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between gap-2 py-[var(--row-y)] text-sm">
              <span className="truncate text-muted-foreground">{formatDiaMes(it.date)} · {it.description ?? "Lançamento"}</span>
              <Valor
                cents={it.type === "INCOME" ? it.amountCents : -it.amountCents}
                variante="tab"
                sinal="sempre"
                tom="auto"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
