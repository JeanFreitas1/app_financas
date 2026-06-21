"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import type { AccountWithBalance } from "@/lib/data/accounts";
import type { CategoryNode } from "@/lib/domain/categoryTree";

interface TxFiltersProps {
  accounts: AccountWithBalance[];
  expenseCategories: CategoryNode[];
  incomeCategories: CategoryNode[];
  current: {
    accountId?: string;
    categoryId?: string;
    from?: string;
    to?: string;
    status?: string;
  };
}

function flattenCategories(nodes: CategoryNode[], depth = 0): Array<{ id: string; name: string; depth: number }> {
  const result: Array<{ id: string; name: string; depth: number }> = [];
  for (const node of nodes) {
    result.push({ id: node.id, name: node.name, depth });
    result.push(...flattenCategories(node.children, depth + 1));
  }
  return result;
}

export function TxFilters({ accounts, expenseCategories, incomeCategories, current }: TxFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function update(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(pathname + "?" + params.toString());
  }

  function clear() {
    router.push(pathname);
  }

  const allCategories = [
    ...flattenCategories(expenseCategories),
    ...flattenCategories(incomeCategories),
  ];

  const hasFilters = !!(current.accountId || current.categoryId || current.from || current.to || (current.status && current.status !== "CLEARED"));

  return (
    <div className="flex flex-wrap gap-2 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      {/* Status filter */}
      <select
        className="flex-1 min-w-[130px] rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        value={current.status ?? "CLEARED"}
        onChange={(e) => update("status", e.target.value)}
        aria-label="Status"
      >
        <option value="ALL">Todos</option>
        <option value="PENDING">Pendentes</option>
        <option value="CLEARED">Confirmados</option>
      </select>

      {/* Account filter */}
      <select
        className="flex-1 min-w-[140px] rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        value={current.accountId ?? ""}
        onChange={(e) => update("accountId", e.target.value)}
      >
        <option value="">Todas as contas</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>

      {/* Category filter */}
      <select
        className="flex-1 min-w-[140px] rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        value={current.categoryId ?? ""}
        onChange={(e) => update("categoryId", e.target.value)}
      >
        <option value="">Todas as categorias</option>
        {allCategories.map((c) => (
          <option key={c.id} value={c.id}>
            {" ".repeat(c.depth * 2)}{c.name}
          </option>
        ))}
      </select>

      {/* From date */}
      <input
        type="date"
        className="flex-1 min-w-[130px] rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        value={current.from ?? ""}
        onChange={(e) => update("from", e.target.value)}
        placeholder="De"
        aria-label="Data inicial"
      />

      {/* To date */}
      <input
        type="date"
        className="flex-1 min-w-[130px] rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        value={current.to ?? ""}
        onChange={(e) => update("to", e.target.value)}
        placeholder="Até"
        aria-label="Data final"
      />

      {/* Clear button */}
      {hasFilters && (
        <button
          type="button"
          onClick={clear}
          className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          Limpar
        </button>
      )}
    </div>
  );
}
