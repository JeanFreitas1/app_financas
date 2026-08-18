import type { Metadata } from "next";
import { RetryButton } from "./retry-button";
import { AuthShell } from "@/components/AuthShell";

export const metadata: Metadata = { title: "Sem conexão" };

export default function OfflinePage() {
  return (
    <AuthShell titulo="Você está sem conexão" descricao="Esta tela ainda não tem cópia salva neste dispositivo.">
      <RetryButton />
    </AuthShell>
  );
}
