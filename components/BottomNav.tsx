"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuickAdd } from "@/components/QuickAddContext";
import { destinoAtivo } from "@/lib/nav";

interface NavItem {
  label: string;
  href: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Início", href: "/dashboard" },
  { label: "Lançamentos", href: "/lancamentos" },
];

const NAV_ITEMS_RIGHT: NavItem[] = [
  { label: "Contas", href: "/contas" },
  { label: "Mais", href: "/mais" },
];

function HomeIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z" />
      <polyline points="9 21 9 12 15 12 15 21" />
    </svg>
  );
}

function LancamentosIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
      <line x1="9" y1="7" x2="15" y2="7" />
      <line x1="9" y1="11" x2="15" y2="11" />
      <line x1="9" y1="15" x2="12" y2="15" />
    </svg>
  );
}

function ContasIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <line x1="2" y1="10" x2="22" y2="10" />
    </svg>
  );
}

function MaisIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <circle cx="12" cy="5" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="19" r="1" fill="currentColor" />
    </svg>
  );
}

const ICON_MAP: Record<string, () => React.ReactElement> = {
  "/dashboard": HomeIcon,
  "/lancamentos": LancamentosIcon,
  "/contas": ContasIcon,
  "/mais": MaisIcon,
};

export function BottomNav() {
  const pathname = usePathname();
  const { openQuickAdd } = useQuickAdd();

  const renderNavItem = (item: NavItem) => {
    const active = destinoAtivo(pathname, item.href);
    const Icon = ICON_MAP[item.href];
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex flex-1 min-w-0 flex-col items-center justify-center gap-1 py-2 text-2xs font-medium transition-colors ${
          active ? "text-primary" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        {Icon && <Icon />}
        <span className="max-w-full truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Navegação rápida"
      className="fixed bottom-0 left-0 right-0 z-50 flex h-[calc(4rem+env(safe-area-inset-bottom))] select-none items-stretch border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {/* Início */}
      {renderNavItem(NAV_ITEMS[0])}

      {/* Lançamentos */}
      {renderNavItem(NAV_ITEMS[1])}

      {/* FAB — quick-add central */}
      <div className="flex flex-1 items-center justify-center">
        <button
          type="button"
          onClick={openQuickAdd}
          aria-label="Adicionar lançamento"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_16px_-4px_var(--primary)] transition-transform hover:bg-primary-hover active:scale-95"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      </div>

      {/* Contas */}
      {renderNavItem(NAV_ITEMS_RIGHT[0])}

      {/* Mais */}
      {renderNavItem(NAV_ITEMS_RIGHT[1])}
    </nav>
  );
}
