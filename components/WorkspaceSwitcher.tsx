"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { WorkspaceKind } from "@prisma/client";
import { switchWorkspace } from "@/lib/actions/workspaces";

export interface SpaceOption {
  id: string;
  name: string;
  kind: WorkspaceKind;
}

// cor por kind, decorativa (aria-hidden) — o nome ao lado é quem carrega a informação
export const KIND_COR: Record<WorkspaceKind, string> = {
  PERSONAL: "var(--chart-2)",
  BUSINESS: "var(--chart-1)",
  OTHER: "var(--chart-6)",
};

function ChevronDown() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-rail-muted" aria-hidden="true">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

export function WorkspaceSwitcher({ spaces, activeId }: { spaces: SpaceOption[]; activeId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const active = spaces.find((s) => s.id === activeId) ?? spaces[0];

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!active) return null;

  async function handleSwitch(id: string) {
    if (id === activeId) {
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      await switchWorkspace(id); // server action existente; redireciona pro /dashboard
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex w-full items-center gap-2 rounded-sm border border-rail-border bg-rail-hover px-2.5 py-2 text-left hover:bg-rail-active"
      >
        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: KIND_COR[active.kind] }} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-rail-foreground">{active.name}</span>
        <ChevronDown />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-md border border-border bg-card p-1 text-foreground shadow-overlay">
          {spaces.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSwitch(s.id)}
              disabled={busy}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
            >
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: KIND_COR[s.kind] }} />
              <span className="flex-1 truncate text-foreground">{s.name}</span>
              {s.id === activeId && <span aria-label="ativo">✓</span>}
            </button>
          ))}
          <div className="my-1 border-t border-border" />
          <Link
            href="/mais/espacos"
            onClick={() => setOpen(false)}
            className="block rounded-sm px-2 py-2 text-sm text-muted-foreground hover:bg-muted"
          >
            Gerenciar espaços
          </Link>
        </div>
      )}
    </div>
  );
}
