import type { ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";
import { BottomNav } from "@/components/BottomNav";
import { QuickAddButton } from "@/components/QuickAddButton";
import { OfflineBanner } from "@/components/OfflineBanner";
import { WorkspaceSwitcher, type SpaceOption } from "@/components/WorkspaceSwitcher";
import { Marca } from "@/components/Marca";

/**
 * A grade do app. Apresentacional de propósito: o layout servidor busca os dados
 * e passa pra cá, e este componente é renderizável em jsdom.
 *
 * O WorkspaceSwitcher aparece duas vezes no DOM (header do celular e topo da
 * sidebar) — um dos dois está sempre em display:none. Trocar de container por
 * breakpoint não dá para fazer sem duplicar o nó.
 */
export function AppShell({
  spaces,
  activeId,
  children,
}: {
  spaces: SpaceOption[];
  activeId: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <OfflineBanner />

      <div className="flex flex-1 flex-col lg:flex-row">
        <Sidebar spaces={spaces} activeId={activeId} />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex select-none items-center justify-between gap-3 bg-rail px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-rail-foreground lg:hidden">
            <Marca tom="rail" />
            <div className="w-44">
              <WorkspaceSwitcher spaces={spaces} activeId={activeId} />
            </div>
          </header>

          <div className="hidden items-center justify-end border-b border-border bg-card px-6 py-2.5 lg:flex">
            <QuickAddButton />
          </div>

          <main className="mx-auto w-full max-w-[1280px] flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
            {children}
          </main>
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
