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

// mesmas cores de kind da tela Espaços/onboarding: pessoal azul, negócio âmbar
const KIND_BG: Record<WorkspaceKind, string> = {
  PERSONAL: "bg-blue-600",
  BUSINESS: "bg-amber-600",
  OTHER: "bg-zinc-600",
};

function ChevronDown() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-muted-foreground" aria-hidden="true">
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
        className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-muted"
      >
        <span aria-hidden="true" className={`flex h-7 w-7 items-center justify-center rounded-lg text-sm font-bold text-white ${KIND_BG[active.kind]}`}>
          {active.name.charAt(0).toUpperCase()}
        </span>
        <span className="max-w-40 truncate text-sm font-semibold text-foreground">{active.name}</span>
        <ChevronDown />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-xl border border-border bg-card p-1 shadow-lg">
          {spaces.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSwitch(s.id)}
              disabled={busy}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
            >
              <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold text-white ${KIND_BG[s.kind]}`}>
                {s.name.charAt(0).toUpperCase()}
              </span>
              <span className="flex-1 truncate text-foreground">{s.name}</span>
              {s.id === activeId && <span aria-label="ativo">✓</span>}
            </button>
          ))}
          <div className="my-1 border-t border-border" />
          <Link
            href="/mais/espacos"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-2 py-2 text-sm text-muted-foreground hover:bg-muted"
          >
            Gerenciar espaços
          </Link>
        </div>
      )}
    </div>
  );
}
