import Link from "next/link";

const ENTRIES = [
  { href: "/mais/espacos", label: "Espaços", icon: "🏢" },
  { href: "/mais/categorias", label: "Categorias", icon: "🏷️" },
  { href: "/mais/orcamento", label: "Orçamento", icon: "🎯" },
  { href: "/mais/recorrencias", label: "Recorrências", icon: "🔁" },
  { href: "/mais/caixinhas", label: "Caixinhas", icon: "🐷" },
  { href: "/mais/perfil", label: "Perfil", icon: "👤" },
];

export default function MaisPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-foreground">Mais</h1>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {ENTRIES.map((e) => (
          <li key={e.href}>
            <Link href={e.href} className="flex min-h-11 items-center gap-3 px-4 py-3">
              <span aria-hidden="true" className="text-lg">{e.icon}</span>
              <span className="flex-1 text-sm font-medium text-foreground">{e.label}</span>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-muted-foreground" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
