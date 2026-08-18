"use client";

import { useEffect, useRef } from "react";
import { useQuickAdd } from "@/components/QuickAddContext";

/**
 * No desktop o quick-add é botão primário no cabeçalho (o FAB flutuante fica só
 * no celular, na BottomNav). Atalho: N — ignorado enquanto se digita.
 */
export function QuickAddButton({ className }: { className?: string }) {
  const { openQuickAdd } = useQuickAdd();
  const abrir = useRef(openQuickAdd);
  abrir.current = openQuickAdd;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo && (alvo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName))) return;
      e.preventDefault();
      abrir.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <button
      type="button"
      onClick={openQuickAdd}
      aria-keyshortcuts="N"
      className={`btn btn-primary ${className ?? ""}`}
    >
      + Novo lançamento
      <kbd aria-hidden="true" className="rounded-sm border border-current px-1 text-2xs opacity-70">N</kbd>
    </button>
  );
}
