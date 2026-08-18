"use client";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  busy?: boolean;
  /** Confirmação destrutiva não usa a cor de ação — sinalizaria o oposto do que faz. */
  destrutivo?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, description, confirmLabel, busy, destrutivo, onConfirm, onCancel }: ConfirmDialogProps) {
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-40 bg-[var(--scrim)]" onClick={onCancel} aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-sm -translate-y-1/2 rounded-lg border border-border bg-card p-5 shadow-overlay"
      >
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="btn btn-ghost flex-1 py-2.5"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`btn flex-1 py-2.5 ${destrutivo ? "btn-danger" : "btn-primary"}`}
          >
            {busy ? "…" : confirmLabel}
          </button>
        </div>
      </div>
    </>
  );
}
