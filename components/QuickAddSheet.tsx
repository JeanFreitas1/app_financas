"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Numpad } from "@/components/Numpad";
import { useQuickAdd } from "@/components/QuickAddContext";
import { createTransaction } from "@/lib/actions/transactions";
import { createCategory } from "@/lib/actions/categories";
import { callAction } from "@/lib/client/callAction";
import { loadDefaults, saveDefaults } from "@/lib/quickadd-defaults";
import { qk } from "@/lib/queryKeys";
import type { ActionResult } from "@/lib/actions/defineAction";
import type { AccountType } from "@prisma/client";

type TxType = "EXPENSE" | "INCOME";

interface AccountOption {
  id: string;
  name: string;
  type: AccountType;
}

interface CategoryOption {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
}

interface QuickAddSheetProps {
  workspaceId: string;
  accounts: AccountOption[];
  expenseCategories: CategoryOption[];
  incomeCategories: CategoryOption[];
}

function todaySP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export function QuickAddSheet({
  workspaceId,
  accounts,
  expenseCategories,
  incomeCategories,
}: QuickAddSheetProps) {
  const { open, closeQuickAdd } = useQuickAdd();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [digits, setDigits] = useState("0");
  const [type, setType] = useState<TxType>("EXPENSE");
  const [categoryId, setCategoryId] = useState<string>("");
  const [accountId, setAccountId] = useState<string>("");
  const [date, setDate] = useState(todaySP());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [installments, setInstallments] = useState(1);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);

  const categories = type === "EXPENSE" ? expenseCategories : incomeCategories;
  const selectedAccount = accounts.find((a) => a.id === accountId);
  const isCard = selectedAccount?.type === "CREDIT_CARD" && type === "EXPENSE";

  // `accounts` é um array novo a cada render do servidor: se entrasse nas deps, um
  // router.refresh() com a folha aberta (ex.: "+ nova" categoria) zeraria valor e seleção.
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  // Prefill defaults on open
  useEffect(() => {
    if (!open) return;
    const accounts = accountsRef.current;
    setDigits("0");
    setType("EXPENSE");
    setDate(todaySP());
    setErrorMsg(null);
    setInstallments(1);
    setNewCatOpen(false);
    setNewCatName("");

    const defaults = loadDefaults(workspaceId, localStorage);
    if (defaults.accountId && accounts.some((a) => a.id === defaults.accountId)) {
      setAccountId(defaults.accountId);
    } else if (accounts.length > 0) {
      setAccountId(accounts[0].id);
    }
    if (defaults.categoryId) {
      setCategoryId(defaults.categoryId);
    } else {
      setCategoryId("");
    }
  }, [open, workspaceId]);

  const mutation = useMutation<
    ActionResult<{ id: string } | { count: number }>,
    Error,
    { accountId: string; categoryId: string; type: TxType; amountCents: number; date: string; installments?: number }
  >({
    mutationFn: (vars) => callAction(() => createTransaction(vars) as Promise<ActionResult<{ id: string } | { count: number }>>),
    onSuccess: (result, vars) => {
      if (!result.ok) {
        setErrorMsg(result.error.message);
        return;
      }
      // Save defaults for next time
      saveDefaults(workspaceId, { accountId: vars.accountId, categoryId: vars.categoryId }, localStorage);
      // Invalidate queries
      queryClient.invalidateQueries({ queryKey: qk.accounts(workspaceId) });
      queryClient.invalidateQueries({ queryKey: qk.transactions(workspaceId) });
      queryClient.invalidateQueries({ queryKey: qk.balance(workspaceId) });
      router.refresh();
      // Reset form and close
      setDigits("0");
      setErrorMsg(null);
      closeQuickAdd();
    },
    onError: (err) => {
      setErrorMsg(err.message);
    },
  });

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    setCreatingCat(true);
    const result = await callAction(() => createCategory({ name, type }));
    setCreatingCat(false);
    if (!result.ok) {
      setErrorMsg(result.error.message);
      return;
    }
    const created = result.data as { id: string };
    setCategoryId(created.id);
    setNewCatOpen(false);
    setNewCatName("");
    setErrorMsg(null);
    router.refresh(); // aparece na lista no próximo open
  }

  function handleSubmit() {
    const amountCents = parseInt(digits || "0", 10);
    if (amountCents <= 0) {
      setErrorMsg("Informe um valor maior que zero.");
      return;
    }
    if (!accountId) {
      setErrorMsg("Selecione uma conta.");
      return;
    }
    setErrorMsg(null);
    mutation.mutate({ accountId, categoryId, type, amountCents, date, installments: isCard ? installments : undefined });
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-[var(--scrim)]"
        onClick={closeQuickAdd}
        aria-label="fechar"
      />

      {/* Sheet */}
      <div className="relative z-10 flex max-h-[92dvh] flex-col rounded-t-lg bg-card px-4 pb-6 pt-4 shadow-overlay">
        {/* Handle + close */}
        <div className="mb-3 flex items-center justify-between">
          <div className="mx-auto h-1 w-10 rounded-full bg-border" />
          <button
            type="button"
            aria-label="fechar"
            onClick={closeQuickAdd}
            className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
          >
            ✕
          </button>
        </div>

        <div className="overflow-y-auto">
          {/* Numpad */}
          <Numpad value={digits} onChange={setDigits} />

          {/* Type toggle */}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => { setType("EXPENSE"); setCategoryId(""); setInstallments(1); }}
              className={`flex-1 rounded-md py-2 text-sm font-semibold transition-colors ${
                type === "EXPENSE"
                  ? "bg-negative text-background"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              Despesa
            </button>
            <button
              type="button"
              onClick={() => { setType("INCOME"); setCategoryId(""); setInstallments(1); }}
              className={`flex-1 rounded-md py-2 text-sm font-semibold transition-colors ${
                type === "INCOME"
                  ? "bg-positive text-background"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              Receita
            </button>
          </div>

          {/* Category chips */}
          <div className="mt-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Categoria</p>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={`rounded-full px-3 py-1 text-sm transition-colors ${
                    categoryId === cat.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  {cat.icon ? `${cat.icon} ` : ""}{cat.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setNewCatOpen(true)}
                className="rounded-full bg-muted px-3 py-1 text-sm text-muted-foreground hover:bg-muted"
              >
                + nova
              </button>
            </div>
            {newCatOpen && (
              <form onSubmit={handleCreateCategory} className="mt-2 flex items-center gap-2">
                <input
                  autoFocus
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Nome da nova categoria"
                  aria-label="Nome da nova categoria"
                  className="field min-w-0 flex-1"
                />
                <button
                  type="submit"
                  disabled={!newCatName.trim() || creatingCat}
                  className="btn btn-primary"
                >
                  {creatingCat ? "…" : "Criar"}
                </button>
                <button
                  type="button"
                  onClick={() => { setNewCatOpen(false); setNewCatName(""); }}
                  className="px-1 py-2 text-sm text-muted-foreground"
                >
                  Cancelar
                </button>
              </form>
            )}
          </div>

          {/* Account chips */}
          <div className="mt-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Conta</p>
            <div className="flex flex-wrap gap-2">
              {accounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => { setAccountId(acc.id); setInstallments(1); }}
                  className={`rounded-full px-3 py-1 text-sm transition-colors ${
                    accountId === acc.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  {acc.name}
                </button>
              ))}
            </div>
          </div>

          {/* Installments (cartão + despesa) */}
          {isCard && (
            <div className="mt-4">
              <label htmlFor="qa-installments" className="mb-1 block text-xs font-medium text-muted-foreground">Parcelas</label>
              <select
                id="qa-installments"
                aria-label="Parcelas"
                value={installments}
                onChange={(e) => setInstallments(Number(e.target.value))}
                className="field w-auto"
              >
                {Array.from({ length: 36 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n === 1 ? "À vista" : `${n}×`}</option>
                ))}
              </select>
            </div>
          )}

          {/* Date */}
          <div className="mt-4">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Data</p>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="field w-auto"
            />
          </div>
          {date > todaySP() && (
            <p className="mt-1 text-xs text-muted-foreground">Agendado — entra como pendente.</p>
          )}

          {/* Error */}
          {errorMsg && (
            <p role="alert" aria-live="assertive" className="mt-3 text-sm text-negative">{errorMsg}</p>
          )}

          {/* Submit */}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={mutation.isPending}
            className="btn btn-primary w-full py-3"
          >
            {mutation.isPending ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
