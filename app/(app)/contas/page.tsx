import { requireWorkspace } from "@/lib/workspace";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { AccountCard } from "@/components/AccountCard";
import { NovaContaButton } from "@/components/NovaContaButton";

export default async function ContasPage() {
  const ctx = await requireWorkspace();
  const accounts = await getAccountsWithBalance(ctx.workspaceId);

  const active = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Contas</h1>
        <NovaContaButton />
      </div>

      {active.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma conta ainda. Crie a primeira!</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {active.map((account) => (
            <li key={account.id}>
              <AccountCard account={account} />
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer select-none text-sm font-medium text-gray-500 hover:text-gray-700">
            Arquivadas ({archived.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {archived.map((account) => (
              <li key={account.id}>
                <AccountCard account={account} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
