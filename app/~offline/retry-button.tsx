"use client";

export function RetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white"
    >
      Tentar de novo
    </button>
  );
}
