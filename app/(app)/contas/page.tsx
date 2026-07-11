import { requireWorkspace } from "@/lib/workspace";
import { getAccountsWithBalance, type AccountWithBalance } from "@/lib/data/accounts";
import { getCardDerived } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { AccountCard } from "@/components/AccountCard";
import { NovaContaButton } from "@/components/NovaContaButton";

export default async function ContasPage() {
  const ctx = await requireWorkspace();
  await matureCardInvoices(ctx.workspaceId);

  const [accounts, cardDerived] = await Promise.all([
    getAccountsWithBalance(ctx.workspaceId),
    getCardDerived(ctx.workspaceId),
  ]);

  const enriched: AccountWithBalance[] = accounts.map((a) => ({ ...a, ...(cardDerived.get(a.id) ?? {}) }));

  const active = enriched.filter((a) => !a.archived);
  const archived = enriched.filter((a) => a.archived);
  const assets = active.filter((a) => a.type !== "CREDIT_CARD");
  const cards = active.filter((a) => a.type === "CREDIT_CARD");

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Contas</h1>
        <NovaContaButton />
      </div>

      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma conta ainda. Crie a primeira!</p>
      ) : (
        <div className="flex flex-col gap-6">
          {assets.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">Ativos</h2>
              <ul className="flex flex-col gap-3">
                {assets.map((account) => (
                  <li key={account.id}><AccountCard account={account} /></li>
                ))}
              </ul>
            </section>
          )}
          {cards.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">Cartões</h2>
              <ul className="flex flex-col gap-3">
                {cards.map((account) => (
                  <li key={account.id}><AccountCard account={account} /></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer select-none text-sm font-medium text-muted-foreground hover:text-foreground">
            Arquivadas ({archived.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {archived.map((account) => (
              <li key={account.id}><AccountCard account={account} /></li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
