import type { ReactNode } from "react";

/** Título de seção: texto pequeno em peso semibold + fio até a borda. Agrupa por espaço, sem moldura. */
export function SectionRule({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <h2 className="text-sm font-semibold text-foreground">{children}</h2>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </div>
  );
}
