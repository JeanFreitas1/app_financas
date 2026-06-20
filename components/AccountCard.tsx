"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AccountType } from "@prisma/client";
import type { AccountWithBalance } from "@/lib/data/accounts";
import { formatCents } from "@/lib/money";
import { AccountFormSheet, ArchiveButton } from "@/components/AccountFormSheet";

const TYPE_LABELS: Record<AccountType, string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CASH: "Dinheiro",
  CREDIT_CARD: "Cartão de crédito",
};

interface AccountCardProps {
  account: AccountWithBalance;
}

export function AccountCard({ account }: AccountCardProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);

  const isNegative = account.balanceCents < 0;

  return (
    <>
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-base font-semibold text-gray-900">
                {account.name}
              </span>
              {account.archived && (
                <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
                  Arquivada
                </span>
              )}
            </div>
            <span className="text-xs text-gray-500">{TYPE_LABELS[account.type]}</span>
          </div>

          <span
            className={`shrink-0 text-xl font-bold ${
              isNegative ? "text-red-600" : "text-gray-900"
            }`}
          >
            {formatCents(account.balanceCents)}
          </span>
        </div>

        {!account.archived && (
          <div className="mt-3 flex items-center gap-3 border-t border-gray-100 pt-3">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="text-xs text-blue-600 underline hover:text-blue-800"
            >
              Editar
            </button>
            <ArchiveButton
              id={account.id}
              onRefresh={() => router.refresh()}
            />
          </div>
        )}
      </div>

      <AccountFormSheet
        editId={account.id}
        editName={account.name}
        open={editOpen}
        onClose={() => setEditOpen(false)}
      />
    </>
  );
}
