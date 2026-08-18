"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_DESTINOS, SECAO_LABEL, destinoAtivo, type NavDestino } from "@/lib/nav";
import { WorkspaceSwitcher, type SpaceOption } from "@/components/WorkspaceSwitcher";

function Item({ destino, ativo }: { destino: NavDestino; ativo: boolean }) {
  return (
    <Link
      href={destino.href}
      aria-current={ativo ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-sm ${
        ativo
          ? "bg-primary font-medium text-primary-foreground"
          : "text-foreground hover:bg-card"
      }`}
    >
      <span aria-hidden="true" className="w-4 shrink-0 text-center leading-none">{destino.emoji}</span>
      <span className="truncate">{destino.label}</span>
    </Link>
  );
}

export function Sidebar({ spaces, activeId }: { spaces: SpaceOption[]; activeId: string }) {
  const pathname = usePathname();
  const grupo = (secao: NavDestino["secao"]) => NAV_DESTINOS.filter((d) => d.secao === secao);

  return (
    <nav
      aria-label="Navegação principal"
      className="hidden w-60 shrink-0 flex-col gap-4 border-r border-border bg-muted p-3 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:self-start lg:overflow-y-auto"
    >
      <div className="border-b border-border pb-3">
        <WorkspaceSwitcher spaces={spaces} activeId={activeId} />
      </div>

      <div>
        <p className="mlabel mb-1.5 px-2.5">{SECAO_LABEL.principal}</p>
        <div className="flex flex-col gap-px">
          {grupo("principal").map((d) => (
            <Item key={d.href} destino={d} ativo={destinoAtivo(pathname, d.href)} />
          ))}
        </div>
      </div>

      <div>
        <p className="mlabel mb-1.5 px-2.5">{SECAO_LABEL.planejamento}</p>
        <div className="flex flex-col gap-px">
          {grupo("planejamento").map((d) => (
            <Item key={d.href} destino={d} ativo={destinoAtivo(pathname, d.href)} />
          ))}
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-px border-t border-border pt-3">
        {grupo("rodape").map((d) => (
          <Item key={d.href} destino={d} ativo={destinoAtivo(pathname, d.href)} />
        ))}
      </div>
    </nav>
  );
}
