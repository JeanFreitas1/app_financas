"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AccountType } from "@prisma/client";
import type { AccountWithBalance } from "@/lib/data/accounts";
import { formatCents } from "@/lib/money";
import { AccountFormSheet, ArchiveButton } from "@/components/AccountFormSheet";
import { Valor } from "@/components/Valor";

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
      <div className="bloco">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-foreground">{account.name}</span>
              {account.archived && <span className="chip shrink-0">Arquivada</span>}
            </div>
            <span className="text-xs text-muted-foreground">{TYPE_LABELS[account.type]}</span>
          </div>

          {isCard ? (
            <div className="shrink-0 text-right">
              <span className="mlabel mb-0.5 block">Fatura atual</span>
              <Valor cents={-(account.currentInvoiceCents ?? 0)} variante="kpi" tom="auto" />
            </div>
          ) : (
            <span className="shrink-0">
              <Valor cents={account.balanceCents} variante="kpi" tom={account.balanceCents < 0 ? "auto" : "neutro"} />
            </span>
          )}
        </div>

        {isCard && (
          <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            {account.creditLimitCents != null && (
              <div className="flex items-center justify-between">
                <span>Limite usado</span>
                <span className="tabular font-mono">
                  {formatCents(account.creditUsedCents ?? 0)} / {formatCents(account.creditLimitCents)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span>
                {account.daysToClosing != null ? `Fecha em ${account.daysToClosing}d` : "—"}
                {" · "}
                {account.daysToDue != null ? `Vence em ${account.daysToDue}d` : "—"}
              </span>
              <Link href={`/contas/${account.id}`} className="text-primary underline">
                Faturas →
              </Link>
            </div>
          </div>
        )}

        {!account.archived && (
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <button type="button" onClick={() => setEditOpen(true)} className="btn btn-ghost">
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
