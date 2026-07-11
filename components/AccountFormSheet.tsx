"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { AccountType } from "@prisma/client";
import type { ActionResult } from "@/lib/actions/defineAction";
import { createAccount, updateAccount, archiveAccount } from "@/lib/actions/accounts";
import { callAction } from "@/lib/client/callAction";
import { parseBRLToCents, formatCents } from "@/lib/money";
import { ConfirmDialog } from "@/components/ConfirmDialog";

type CreatePayload = {
  name: string;
  type: AccountType;
  openingBalanceCents: number;
  creditLimitCents?: number;
  closingDay?: number;
  dueDay?: number;
};
type UpdatePayload = { id: string; name?: string; creditLimitCents?: number; closingDay?: number; dueDay?: number };
type ArchivePayload = { id: string };

const TYPE_LABELS: Record<AccountType, string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CASH: "Dinheiro",
  CREDIT_CARD: "Cartão de crédito",
};

const ACCOUNT_TYPES: AccountType[] = ["CHECKING", "SAVINGS", "CASH", "CREDIT_CARD"];

interface AccountFormSheetProps {
  /** undefined → create mode; an id string → edit mode */
  editId?: string;
  editName?: string;
  editType?: AccountType;
  editCreditLimit?: number;
  editClosingDay?: number;
  editDueDay?: number;
  open: boolean;
  onClose: () => void;
}

export function AccountFormSheet({ editId, editName, editType, editCreditLimit, editClosingDay, editDueDay, open, onClose }: AccountFormSheetProps) {
  const router = useRouter();
  const isEdit = Boolean(editId);

  const [name, setName] = useState(editName ?? "");
  const [type, setType] = useState<AccountType>("CHECKING");
  const [openingBalance, setOpeningBalance] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isCard = type === "CREDIT_CARD";

  useEffect(() => {
    if (open) {
      setName(editName ?? "");
      setType(editType ?? "CHECKING");
      setOpeningBalance("");
      setCreditLimit(editCreditLimit != null ? String(editCreditLimit) : "");
      setClosingDay(editClosingDay != null ? String(editClosingDay) : "");
      setDueDay(editDueDay != null ? String(editDueDay) : "");
      setErrorMsg(null);
      setFieldErrors({});
    }
  }, [open, editId, editName, editType, editCreditLimit, editClosingDay, editDueDay]);

  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) setTimeout(() => nameRef.current?.focus(), 50);
  }, [open]);

  if (!open) return null;

  function handleResult<T>(res: ActionResult<T>) {
    if (res.ok) {
      onClose();
      router.refresh();
    } else {
      setErrorMsg(res.error.message);
      setFieldErrors(res.error.fields ?? {});
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setFieldErrors({});
    try {
      if (isEdit && editId) {
        const payload: UpdatePayload = isCard
          ? {
              id: editId,
              name,
              creditLimitCents: creditLimit ? parseBRLToCents(creditLimit) : undefined,
              closingDay: closingDay ? Number(closingDay) : undefined,
              dueDay: dueDay ? Number(dueDay) : undefined,
            }
          : { id: editId, name };
        const res = await callAction(() => updateAccount(payload));
        handleResult(res);
      } else {
        const payload: CreatePayload = isCard
          ? {
              name,
              type,
              openingBalanceCents: 0,
              creditLimitCents: creditLimit ? parseBRLToCents(creditLimit) : undefined,
              closingDay: closingDay ? Number(closingDay) : undefined,
              dueDay: dueDay ? Number(dueDay) : undefined,
            }
          : { name, type, openingBalanceCents: parseBRLToCents(openingBalance) };
        const res = await callAction(() => createAccount(payload));
        handleResult(res);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Editar conta" : "Nova conta"}
        className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl bg-card p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{isEdit ? "Editar conta" : "Nova conta"}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-muted-foreground hover:text-foreground" aria-label="Fechar">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {errorMsg && <div role="alert" aria-live="assertive" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{errorMsg}</div>}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label htmlFor="account-name" className="mb-1 block text-sm font-medium text-foreground">Nome</label>
            <input
              ref={nameRef}
              id="account-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Nubank, Caixa..."
              required
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {fieldErrors["name"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["name"]}</p>}
          </div>

          {!isEdit && (
            <div>
              <label htmlFor="account-type" className="mb-1 block text-sm font-medium text-foreground">Tipo</label>
              <select
                id="account-type"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>{TYPE_LABELS[t]}</option>
                ))}
              </select>
              {fieldErrors["type"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["type"]}</p>}
            </div>
          )}

          {!isEdit && !isCard && (
            <div>
              <label htmlFor="account-opening-balance" className="mb-1 block text-sm font-medium text-foreground">Saldo inicial</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
                <input
                  id="account-opening-balance"
                  type="text"
                  inputMode="numeric"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-border py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              {openingBalance && <p className="mt-1 text-xs text-muted-foreground">= {formatCents(parseBRLToCents(openingBalance))}</p>}
              {fieldErrors["openingBalanceCents"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["openingBalanceCents"]}</p>}
            </div>
          )}

          {isCard && (
            <>
              <div>
                <label htmlFor="account-credit-limit" className="mb-1 block text-sm font-medium text-foreground">Limite do cartão</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
                  <input
                    id="account-credit-limit"
                    type="text"
                    inputMode="numeric"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    placeholder="0,00"
                    className="w-full rounded-lg border border-border py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                {creditLimit && <p className="mt-1 text-xs text-muted-foreground">= {formatCents(parseBRLToCents(creditLimit))}</p>}
                {fieldErrors["creditLimitCents"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["creditLimitCents"]}</p>}
              </div>

              <div className="flex gap-3">
                <div className="flex-1">
                  <label htmlFor="account-closing-day" className="mb-1 block text-sm font-medium text-foreground">Dia de fechamento</label>
                  <input
                    id="account-closing-day"
                    type="number"
                    step={1}
                    inputMode="numeric"
                    min={1}
                    max={31}
                    value={closingDay}
                    onChange={(e) => setClosingDay(e.target.value)}
                    placeholder="20"
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  {fieldErrors["closingDay"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["closingDay"]}</p>}
                </div>
                <div className="flex-1">
                  <label htmlFor="account-due-day" className="mb-1 block text-sm font-medium text-foreground">Dia de vencimento</label>
                  <input
                    id="account-due-day"
                    type="number"
                    step={1}
                    inputMode="numeric"
                    min={1}
                    max={31}
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    placeholder="5"
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  {fieldErrors["dueDay"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["dueDay"]}</p>}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Salvando..." : isEdit ? "Salvar alterações" : "Criar conta"}
          </button>
        </form>
      </div>
    </>
  );
}

interface ArchiveButtonProps {
  id: string;
  onRefresh: () => void;
  disabled?: boolean;
}

export function ArchiveButton({ id, onRefresh, disabled }: ArchiveButtonProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleArchive() {
    setConfirmOpen(false);
    setLoading(true);
    setError(null);
    try {
      const payload: ArchivePayload = { id };
      const res = await callAction(() => archiveAccount(payload));
      if (res.ok) {
        onRefresh();
      } else {
        setError(res.error.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <span>
      {error && <span role="alert" aria-live="assertive" className="mr-2 text-xs text-red-500">{error}</span>}
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={loading || disabled}
        className="text-xs text-muted-foreground underline hover:text-foreground disabled:opacity-50"
      >
        {loading ? "Arquivando..." : "Arquivar"}
      </button>
      <ConfirmDialog
        open={confirmOpen}
        title="Arquivar conta"
        description="Ela ficará oculta da lista principal."
        confirmLabel="Arquivar"
        onConfirm={handleArchive}
        onCancel={() => setConfirmOpen(false)}
      />
    </span>
  );
}
