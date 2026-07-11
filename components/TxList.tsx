import type { TransferDirection, TxType } from "@prisma/client";
import type { listTransactions } from "@/lib/data/transactions";
import { formatCents } from "@/lib/money";

type TxRow = Awaited<ReturnType<typeof listTransactions>>[number];

interface TxListProps {
  groups: Array<{ day: string; items: TxRow[] }>;
}

const DAY_FMT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "short",
  weekday: "short",
});

function formatDay(day: string): string {
  const d = new Date(day + "T12:00:00-03:00");
  return DAY_FMT.format(d);
}

function amountSign(type: TxType, transferDirection: TransferDirection | null): 1 | -1 {
  if (type === "INCOME") return 1;
  if (type === "EXPENSE") return -1;
  // TRANSFER
  if (transferDirection === "IN") return 1;
  return -1; // OUT or null
}

function amountColor(type: TxType, transferDirection: TransferDirection | null): string {
  const sign = amountSign(type, transferDirection);
  return sign > 0 ? "text-green-600" : "text-red-600";
}

function formattedAmount(type: TxType, transferDirection: TransferDirection | null, amountCents: number): string {
  const sign = amountSign(type, transferDirection);
  const formatted = formatCents(amountCents);
  return sign > 0 ? `+${formatted}` : `-${formatted}`;
}

function TxRow({ tx }: { tx: TxRow }) {
  const color = amountColor(tx.type, tx.transferDirection);
  const amount = formattedAmount(tx.type, tx.transferDirection, tx.amountCents);
  const label = tx.description ?? tx.category?.name ?? "Sem descrição";
  const whoCreated = tx.createdBy
    ? (tx.createdBy.name ?? tx.createdBy.email ?? "—")
    : "—";

  const categoryEmoji = tx.category?.icon ?? null;
  const categoryColor = tx.category?.color ?? null;

  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      {/* Category icon / color dot */}
      <div className="shrink-0">
        {categoryEmoji ? (
          <span className="text-xl leading-none">{categoryEmoji}</span>
        ) : (
          <span
            className="block h-5 w-5 rounded-full border border-border"
            style={{ backgroundColor: categoryColor ?? "#d1d5db" }}
          />
        )}
      </div>

      {/* Main info */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-foreground">{label}</span>
          {tx.status === "PENDING" && (
            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-700">
              Pendente
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{tx.account.name}</span>
          <span className="shrink-0">·</span>
          <span className="truncate">{whoCreated}</span>
        </div>
      </div>

      {/* Amount */}
      <div className={`shrink-0 text-sm font-semibold tabular-nums ${color}`}>{amount}</div>
    </div>
  );
}

export function TxList({ groups }: TxListProps) {
  if (groups.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground shadow-sm">
        Nenhum lançamento encontrado.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ day, items }) => (
        <div key={day} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          {/* Day header */}
          <div className="border-b border-border bg-muted px-4 py-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {formatDay(day)}
            </span>
          </div>

          {/* Transactions */}
          <div className="divide-y divide-border">
            {items.map((tx) => (
              <TxRow key={tx.id} tx={tx} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
