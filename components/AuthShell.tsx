import type { ReactNode } from "react";

/**
 * Moldura das rotas fora do shell (app): login, onboarding, convite e offline.
 * A marca aparece em latão — é um dos três lugares onde o acento existe.
 */
export function AuthShell({
  titulo,
  descricao,
  children,
}: {
  titulo: string;
  descricao?: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-primary" />
          <span className="text-sm font-semibold tracking-[-0.015em] text-foreground">Finanças</span>
        </div>

        <h1 className="text-xl font-semibold tracking-[-0.025em] text-foreground">{titulo}</h1>
        {descricao && <p className="mt-1.5 text-sm text-muted-foreground">{descricao}</p>}

        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
