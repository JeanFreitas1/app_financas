import Link from "next/link";
import { HUB_DESTINOS } from "@/lib/nav";

export default function MaisPage() {
  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Mais</h1>
      <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
        {HUB_DESTINOS.map((d) => (
          <li key={d.href}>
            <Link href={d.href} className="flex min-h-11 items-center gap-3 px-4 py-3">
              <span aria-hidden="true" className="text-md">{d.emoji}</span>
              <span className="flex-1 text-sm font-medium text-foreground">{d.label}</span>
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
