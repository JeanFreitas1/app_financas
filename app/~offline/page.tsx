import type { Metadata } from "next";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "Sem conexão" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-4xl" aria-hidden="true">📡</p>
      <h1 className="text-xl font-semibold text-foreground">Você está sem conexão</h1>
      <p className="text-sm text-muted-foreground">Esta tela ainda não tem cópia salva neste dispositivo.</p>
      <RetryButton />
    </main>
  );
}
