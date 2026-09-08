"use client";

import { useEffect, useRef } from "react";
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

  // `searchParams` (e window.location) só refletem a URL depois que a navegação termina:
  // trocar dois filtros em sequência perdia o primeiro. O ref guarda o que já foi pedido.
  const pendente = useRef<URLSearchParams | null>(null);
  useEffect(() => {
    pendente.current = null; // a URL alcançou o pedido
  }, [searchParams]);

  function update(key: string, value: string) {
    const params = new URLSearchParams((pendente.current ?? searchParams).toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    pendente.current = params;
    router.push(pathname + "?" + params.toString());
  }

  function clear() {
    pendente.current = new URLSearchParams();
    router.push(pathname);
  }

  const allCategories = [
    ...flattenCategories(expenseCategories),
    ...flattenCategories(incomeCategories),
  ];

  const hasFilters = !!(current.accountId || current.categoryId || current.from || current.to || (current.status && current.status !== "CLEARED"));

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2.5">
      {/* Status filter */}
      <select
        className="field w-auto min-w-[8.5rem] flex-1 md:flex-none"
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
        className="field w-auto min-w-[8.5rem] flex-1 md:flex-none"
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
        className="field w-auto min-w-[8.5rem] flex-1 md:flex-none"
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
        className="field w-auto min-w-[8.5rem] flex-1 md:flex-none"
        value={current.from ?? ""}
        onChange={(e) => update("from", e.target.value)}
        placeholder="De"
        aria-label="Data inicial"
      />

      {/* To date */}
      <input
        type="date"
        className="field w-auto min-w-[8.5rem] flex-1 md:flex-none"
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
          className="btn btn-ghost shrink-0"
        >
          Limpar
        </button>
      )}
    </div>
  );
}
