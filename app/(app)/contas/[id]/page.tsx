import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/workspace";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { getCardInvoices } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { InvoicePayButton } from "@/components/InvoicePayButton";
import { formatCents } from "@/lib/money";

const STATUS_LABEL: Record<"OPEN" | "CLOSED" | "PAID", string> = {
  OPEN: "Aberta",
  CLOSED: "Fechada",
  PAID: "Paga",
};

const FMT = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

export default async function CartaoDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireWorkspace();
  await matureCardInvoices(ctx.workspaceId);

  const [accounts, invoices] = await Promise.all([
    getAccountsWithBalance(ctx.workspaceId),
    getCardInvoices(ctx.workspaceId, id),
  ]);

  const account = accounts.find((a) => a.id === id);
  if (!account || account.type !== "CREDIT_CARD") notFound();

  const assetAccounts = accounts
    .filter((a) => a.type !== "CREDIT_CARD" && !a.archived)
    .map((a) => ({ id: a.id, name: a.name }));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-foreground">{account.name}</h1>

      {invoices.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura ainda. Lance uma compra no cartão.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {invoices.map((inv) => (
            <li key={inv.id} className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-base font-semibold text-foreground">{inv.month}</div>
                  <div className="text-xs text-muted-foreground">
                    Fecha {FMT.format(inv.closingDate)} · Vence {FMT.format(inv.dueDate)} · {STATUS_LABEL[inv.status]}
                  </div>
                </div>
                <div className="text-lg font-bold tabular-nums text-foreground">{formatCents(inv.totalCents)}</div>
              </div>
              {inv.status !== "PAID" && inv.totalCents > 0 && (
                <InvoicePayButton invoiceId={inv.id} totalCents={inv.totalCents} assetAccounts={assetAccounts} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
