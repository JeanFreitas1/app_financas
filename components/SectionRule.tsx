import type { ReactNode } from "react";

/** Título de seção: rótulo micro + fio até a borda. Agrupa por espaço, sem moldura. */
export function SectionRule({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3.5 flex items-center gap-3">
      <h2 className="mlabel">{children}</h2>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </div>
  );
}
