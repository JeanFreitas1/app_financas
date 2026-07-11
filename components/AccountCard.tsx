"use client";

import { useState } from "react";
import Link from "next/link";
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
  const isCard = account.type === "CREDIT_CARD";

  return (
    <>
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-base font-semibold text-foreground">{account.name}</span>
              {account.archived && (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Arquivada</span>
              )}
            </div>
            <span className="text-xs text-muted-foreground">{TYPE_LABELS[account.type]}</span>
          </div>

          {isCard ? (
            <div className="shrink-0 text-right">
              <div className="text-xs text-muted-foreground">Fatura atual</div>
              <div className="text-xl font-bold text-red-600">{formatCents(account.currentInvoiceCents ?? 0)}</div>
            </div>
          ) : (
            <span className={`shrink-0 text-xl font-bold ${account.balanceCents < 0 ? "text-red-600" : "text-foreground"}`}>
              {formatCents(account.balanceCents)}
            </span>
          )}
        </div>

        {isCard && (
          <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            {account.creditLimitCents != null && (
              <div className="flex items-center justify-between">
                <span>Limite usado</span>
                <span className="tabular-nums">
                  {formatCents(account.creditUsedCents ?? 0)} / {formatCents(account.creditLimitCents)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-muted-foreground">
              <span>
                {account.daysToClosing != null ? `Fecha em ${account.daysToClosing}d` : "—"}
                {" · "}
                {account.daysToDue != null ? `Vence em ${account.daysToDue}d` : "—"}
              </span>
              <Link href={`/contas/${account.id}`} className="text-blue-600 underline hover:text-blue-800">
                Faturas →
              </Link>
            </div>
          </div>
        )}

        {!account.archived && (
          <div className="mt-3 flex items-center gap-3 border-t border-border pt-3">
            <button type="button" onClick={() => setEditOpen(true)} className="text-xs text-blue-600 underline hover:text-blue-800">
              Editar
            </button>
            <ArchiveButton id={account.id} onRefresh={() => router.refresh()} />
          </div>
        )}
      </div>

      <AccountFormSheet
        editId={account.id}
        editName={account.name}
        editType={account.type}
        editCreditLimit={account.creditLimitCents ?? undefined}
        editClosingDay={account.closingDay ?? undefined}
        editDueDay={account.dueDay ?? undefined}
        open={editOpen}
        onClose={() => setEditOpen(false)}
      />
    </>
  );
}
