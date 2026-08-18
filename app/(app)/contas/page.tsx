import { requireWorkspace } from "@/lib/workspace";
import { getAccountsWithBalance, type AccountWithBalance } from "@/lib/data/accounts";
import { getCardDerived } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { AccountCard } from "@/components/AccountCard";
import { NovaContaButton } from "@/components/NovaContaButton";
import { SectionRule } from "@/components/SectionRule";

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
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Contas</h1>
        <NovaContaButton />
      </div>

      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma conta ainda. Crie a primeira!</p>
      ) : (
        <div className="grid gap-[var(--stack)] md:grid-cols-2">
          {assets.length > 0 && (
            <section>
              <SectionRule>Ativos</SectionRule>
              <ul className="flex flex-col gap-3">
                {assets.map((account) => (
                  <li key={account.id}><AccountCard account={account} /></li>
                ))}
              </ul>
            </section>
          )}
          {cards.length > 0 && (
            <section>
              <SectionRule>Cartões</SectionRule>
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
        <details>
          <summary className="cursor-pointer select-none text-sm font-medium text-muted-foreground hover:text-foreground">
            Arquivadas ({archived.length})
          </summary>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {archived.map((account) => (
              <li key={account.id}><AccountCard account={account} /></li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
