export type NavSecao = "principal" | "planejamento" | "rodape";

export interface NavDestino {
  href: string;
  label: string;
  emoji: string;
  secao: NavSecao;
}

/**
 * Fonte única dos destinos navegáveis. A Sidebar (desktop) mostra os 9; o hub
 * /mais mostra os 6 que não cabem na BottomNav. Mexer aqui muda os dois — que é
 * exatamente o ponto: eles divergiam.
 */
export const NAV_DESTINOS: NavDestino[] = [
  { href: "/dashboard", label: "Painel", emoji: "📊", secao: "principal" },
  { href: "/lancamentos", label: "Lançamentos", emoji: "🧾", secao: "principal" },
  { href: "/contas", label: "Contas", emoji: "💳", secao: "principal" },
  { href: "/mais/orcamento", label: "Orçamento", emoji: "🎯", secao: "planejamento" },
  { href: "/mais/caixinhas", label: "Caixinhas", emoji: "🐷", secao: "planejamento" },
  { href: "/mais/recorrencias", label: "Recorrências", emoji: "🔁", secao: "planejamento" },
  { href: "/mais/categorias", label: "Categorias", emoji: "🏷️", secao: "planejamento" },
  { href: "/mais/espacos", label: "Espaços", emoji: "🏢", secao: "rodape" },
  { href: "/mais/perfil", label: "Perfil", emoji: "👤", secao: "rodape" },
];

export const SECAO_LABEL: Record<"principal" | "planejamento", string> = {
  principal: "Principal",
  planejamento: "Planejamento",
};

/** O hub /mais existe só no celular: lista o que a BottomNav não alcança. */
export const HUB_DESTINOS = NAV_DESTINOS.filter((d) => d.secao !== "principal");

export function destinoAtivo(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}
