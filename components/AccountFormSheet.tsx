"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { AccountType } from "@prisma/client";
import type { ActionResult } from "@/lib/actions/defineAction";
import { createAccount, updateAccount, archiveAccount } from "@/lib/actions/accounts";
import { parseBRLToCents, formatCents } from "@/lib/money";

type CreatePayload = { name: string; type: AccountType; openingBalanceCents: number };
type UpdatePayload = { id: string; name?: string };
type ArchivePayload = { id: string };

const TYPE_LABELS: Record<Exclude<AccountType, "CREDIT_CARD">, string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CASH: "Dinheiro",
};

const ACCOUNT_TYPES: Exclude<AccountType, "CREDIT_CARD">[] = ["CHECKING", "SAVINGS", "CASH"];

interface AccountFormSheetProps {
  /** undefined → create mode; an id string → edit mode */
  editId?: string;
  editName?: string;
  open: boolean;
  onClose: () => void;
}

export function AccountFormSheet({ editId, editName, open, onClose }: AccountFormSheetProps) {
  const router = useRouter();
  const isEdit = Boolean(editId);

  const [name, setName] = useState(editName ?? "");
  const [type, setType] = useState<Exclude<AccountType, "CREDIT_CARD">>("CHECKING");
  const [openingBalance, setOpeningBalance] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Reset form when sheet opens / switches between create and edit
  useEffect(() => {
    if (open) {
      setName(editName ?? "");
      setType("CHECKING");
      setOpeningBalance("");
      setErrorMsg(null);
      setFieldErrors({});
    }
  }, [open, editId, editName]);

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
        const payload: UpdatePayload = { id: editId, name };
        const res = await updateAccount(payload);
        handleResult(res);
      } else {
        const payload: CreatePayload = {
          name,
          type,
          openingBalanceCents: parseBRLToCents(openingBalance),
        };
        const res = await createAccount(payload);
        handleResult(res);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Editar conta" : "Nova conta"}
        className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {isEdit ? "Editar conta" : "Nova conta"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-gray-400 hover:text-gray-700"
            aria-label="Fechar"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Name */}
          <div>
            <label htmlFor="account-name" className="mb-1 block text-sm font-medium text-gray-700">
              Nome
            </label>
            <input
              ref={nameRef}
              id="account-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Nubank, Caixa..."
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {fieldErrors["name"] && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors["name"]}</p>
            )}
          </div>

          {/* Type — only shown when creating */}
          {!isEdit && (
            <div>
              <label htmlFor="account-type" className="mb-1 block text-sm font-medium text-gray-700">
                Tipo
              </label>
              <select
                id="account-type"
                value={type}
                onChange={(e) => setType(e.target.value as Exclude<AccountType, "CREDIT_CARD">)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              {fieldErrors["type"] && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors["type"]}</p>
              )}
            </div>
          )}

          {/* Opening balance — only shown when creating */}
          {!isEdit && (
            <div>
              <label htmlFor="account-opening-balance" className="mb-1 block text-sm font-medium text-gray-700">
                Saldo inicial
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
                  R$
                </span>
                <input
                  id="account-opening-balance"
                  type="text"
                  inputMode="numeric"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              {openingBalance && (
                <p className="mt-1 text-xs text-gray-500">
                  = {formatCents(parseBRLToCents(openingBalance))}
                </p>
              )}
              {fieldErrors["openingBalanceCents"] && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors["openingBalanceCents"]}</p>
              )}
            </div>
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

// Separate archive action component (used from AccountCard)
interface ArchiveButtonProps {
  id: string;
  onRefresh: () => void;
  disabled?: boolean;
}

export function ArchiveButton({ id, onRefresh, disabled }: ArchiveButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleArchive() {
    if (!confirm("Arquivar esta conta? Ela ficará oculta da lista principal.")) return;
    setLoading(true);
    setError(null);
    try {
      const payload: ArchivePayload = { id };
      const res = await archiveAccount(payload);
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
      {error && <span className="mr-2 text-xs text-red-500">{error}</span>}
      <button
        type="button"
        onClick={handleArchive}
        disabled={loading || disabled}
        className="text-xs text-gray-400 underline hover:text-gray-600 disabled:opacity-50"
      >
        {loading ? "Arquivando..." : "Arquivar"}
      </button>
    </span>
  );
}
