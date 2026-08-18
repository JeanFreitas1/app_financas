"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { payCardInvoice } from "@/lib/actions/cardInvoices";
import { callAction } from "@/lib/client/callAction";
import { formatCents } from "@/lib/money";
import { ConfirmDialog } from "@/components/ConfirmDialog";

interface AssetOption { id: string; name: string }

export function InvoicePayButton({
  invoiceId,
  totalCents,
  assetAccounts,
}: {
  invoiceId: string;
  totalCents: number;
  assetAccounts: AssetOption[];
}) {
  const router = useRouter();
  const [fromAccountId, setFromAccountId] = useState(assetAccounts[0]?.id ?? "");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function requestPay() {
    if (!fromAccountId) { setError("Selecione a conta de origem."); return; }
    setError(null);
    setConfirmOpen(true);
  }

  async function pay() {
    setConfirmOpen(false);
    setBusy(true);
    const res = await callAction(() => payCardInvoice({ invoiceId, fromAccountId }));
    setBusy(false);
    if (!res.ok) { setError(res.error.message); return; }
    router.refresh();
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select
        value={fromAccountId}
        onChange={(e) => setFromAccountId(e.target.value)}
        aria-label="Conta de origem do pagamento"
        className="field w-auto"
      >
        {assetAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button
        type="button"
        onClick={requestPay}
        disabled={busy || assetAccounts.length === 0}
        className="btn btn-primary"
      >
        {busy ? "Pagando…" : "Pagar fatura"}
      </button>
      {error && <span role="alert" aria-live="assertive" className="text-xs text-negative">{error}</span>}
      <ConfirmDialog
        open={confirmOpen}
        title="Pagar fatura"
        description={`Pagar ${formatCents(totalCents)} desta fatura?`}
        confirmLabel="Pagar"
        onConfirm={pay}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
