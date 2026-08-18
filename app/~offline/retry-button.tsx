"use client";

export function RetryButton() {
  return (
    <button type="button" onClick={() => window.location.reload()} className="btn btn-primary w-full py-3">
      Tentar de novo
    </button>
  );
}
