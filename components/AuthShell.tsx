import type { ReactNode } from "react";
import { Marca } from "@/components/Marca";

/**
 * Moldura das rotas fora do shell (app): login, onboarding, convite e offline.
 * Um cartão branco sobre o papel frio, com a marca no topo.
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
        <Marca className="mb-6" />
        <div className="bloco !p-6">
          <h1 className="text-lg font-semibold text-foreground">{titulo}</h1>
          {descricao && <p className="mt-1.5 text-sm text-muted-foreground">{descricao}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </main>
  );
}
