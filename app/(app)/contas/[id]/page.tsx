import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/workspace";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { getCardInvoices } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { InvoicePayButton } from "@/components/InvoicePayButton";
import { Valor } from "@/components/Valor";
import { SectionRule } from "@/components/SectionRule";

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

  const emAberto = invoices
    .filter((inv) => inv.status !== "PAID")
    .reduce((soma, inv) => soma + inv.totalCents, 0);

  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">{account.name}</h1>

      <div className="grid gap-4 sm:grid-cols-3 sm:gap-0">
        <div>
          <span className="mlabel mb-1.5 block">Fatura atual</span>
          <Valor cents={-(account.currentInvoiceCents ?? 0)} variante="hero" tom="auto" />
        </div>
        <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
          <span className="mlabel mb-1.5 block">Fecha em</span>
          <span className="text-lg font-semibold">{account.daysToClosing != null ? `${account.daysToClosing}d` : "—"}</span>
        </div>
        <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
          <span className="mlabel mb-1.5 block">Vence em</span>
          <span className="text-lg font-semibold">{account.daysToDue != null ? `${account.daysToDue}d` : "—"}</span>
        </div>
      </div>

      {invoices.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura ainda. Lance uma compra no cartão.</p>
      ) : (
        <section>
          <SectionRule>Faturas</SectionRule>
          <table className="w-full border-collapse">
            <thead className="max-md:hidden">
              <tr className="border-b border-border">
                <th scope="col" className="mlabel pb-1.5 text-left">Mês</th>
                <th scope="col" className="mlabel pb-1.5 text-left">Fecha · vence · status</th>
                <th scope="col" className="mlabel pb-1.5 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id} className="border-b border-border align-baseline">
                  <td className="py-[var(--row-y)] pr-3 text-sm font-medium text-foreground">{inv.month}</td>
                  <td className="py-[var(--row-y)] pr-3 text-xs text-muted-foreground">
                    <div>
                      Fecha {FMT.format(inv.closingDate)} · Vence {FMT.format(inv.dueDate)}
                      <span className="chip ml-1.5">{STATUS_LABEL[inv.status]}</span>
                    </div>
                    {inv.status !== "PAID" && inv.totalCents > 0 && (
                      <InvoicePayButton invoiceId={inv.id} totalCents={inv.totalCents} assetAccounts={assetAccounts} />
                    )}
                  </td>
                  <td className="py-[var(--row-y)] text-right">
                    <Valor cents={-inv.totalCents} variante="tab" sinal="sempre" tom="auto" />
                  </td>
                </tr>
              ))}
              {/* régua dupla: o que vem abaixo é de outra ordem */}
              <tr className="border-t-2 border-border-strong">
                <td colSpan={2} className="pt-2.5 text-sm font-semibold text-foreground">Total em aberto</td>
                <td className="pt-2.5 text-right">
                  <Valor cents={-emAberto} variante="tab" sinal="sempre" tom="auto" className="font-semibold" />
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
