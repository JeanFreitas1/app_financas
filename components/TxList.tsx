import type { TransferDirection, TxType } from "@prisma/client";
import type { listTransactions } from "@/lib/data/transactions";
import { Valor } from "@/components/Valor";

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

function Linha({ tx }: { tx: TxRow }) {
  const label = tx.description ?? tx.category?.name ?? "Sem descrição";
  const whoCreated = tx.createdBy ? (tx.createdBy.name ?? tx.createdBy.email ?? "—") : "—";
  const cents = amountSign(tx.type, tx.transferDirection) * tx.amountCents;

  return (
    <tr className="border-b border-border last:border-0">
      <td className="py-[var(--row-y)] pr-3 align-baseline">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-foreground">{label}</span>
          {tx.status === "PENDING" && <span className="chip shrink-0">Pendente</span>}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{tx.account.name}</span>
          <span className="shrink-0">·</span>
          <span className="truncate">{whoCreated}</span>
        </div>
      </td>

      <td data-col="categoria" className="hidden w-36 py-[var(--row-y)] pr-3 align-baseline md:table-cell">
        {tx.category ? (
          <span className="chip inline-flex items-center gap-1.5">
            {tx.category.icon ? (
              <span aria-hidden="true">{tx.category.icon}</span>
            ) : (
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: tx.category.color ?? "var(--border-strong)" }}
              />
            )}
            {tx.category.name}
          </span>
        ) : null}
      </td>

      <td className="w-32 py-[var(--row-y)] text-right align-baseline">
        <Valor cents={cents} variante="tab" sinal="sempre" tom="auto" />
      </td>
    </tr>
  );
}

export function TxList({ groups }: TxListProps) {
  if (groups.length === 0) {
    return (
      <div className="rounded-md border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
        Nenhum lançamento encontrado.
      </div>
    );
  }

  return (
    <table className="w-full border-collapse">
      {/* abaixo de md a tabela perde o cabeçalho e a coluna de categoria:
          mesma tabela, virada lista. */}
      <thead className="max-md:hidden">
        <tr className="border-b border-border">
          <th scope="col" className="mlabel pb-1.5 text-left">Descrição</th>
          <th scope="col" className="mlabel pb-1.5 text-left">Categoria</th>
          <th scope="col" className="mlabel pb-1.5 text-right">Valor</th>
        </tr>
      </thead>

      {groups.map(({ day, items }) => (
        <tbody key={day}>
          <tr>
            <th scope="rowgroup" colSpan={3} className="mlabel border-b border-border pb-1 pt-4 text-left">
              {formatDay(day)}
            </th>
          </tr>
          {items.map((tx) => <Linha key={tx.id} tx={tx} />)}
        </tbody>
      ))}
    </table>
  );
}
