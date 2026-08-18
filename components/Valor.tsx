import { formatCents } from "@/lib/money";

export type ValorVariante = "hero" | "kpi" | "tab" | "inline";

export interface ValorProps {
  /** Centavos COM sinal — negativo é saída. Quem chama decide o sinal. */
  cents: number;
  variante?: ValorVariante;
  /** "auto" (default): só o negativo mostra sinal. "sempre": + e −. "nunca": nenhum. */
  sinal?: "auto" | "sempre" | "nunca";
  /** "neutro" (default): sem cor. "auto": --positive/--negative pelo sinal. */
  tom?: "neutro" | "auto";
  className?: string;
}

const VARIANTE: Record<ValorVariante, string> = {
  hero: "text-2xl font-semibold leading-none",
  kpi: "text-lg font-semibold leading-[1.1]",
  tab: "font-mono text-sm font-medium tracking-normal",
  inline: "",
};

const MENOS = "−"; // U+2212 MINUS SIGN — não é hífen

/** "R$ 1.234,56" → { simbolo: "R$", inteiro: "1.234", centavos: ",56" } */
function fatiar(cents: number) {
  const bruto = formatCents(cents);
  const digitos = bruto.replace(/^[^\d]*/, "");
  const simbolo = bruto.slice(0, bruto.length - digitos.length).trim();
  const virgula = digitos.lastIndexOf(",");
  return {
    simbolo,
    inteiro: virgula < 0 ? digitos : digitos.slice(0, virgula),
    centavos: virgula < 0 ? "" : digitos.slice(virgula),
  };
}

export function Valor({ cents, variante = "inline", sinal = "auto", tom = "neutro", className }: ValorProps) {
  const negativo = cents < 0;
  const { simbolo, inteiro, centavos } = fatiar(Math.abs(cents));

  const prefixo = sinal === "nunca" ? "" : negativo ? MENOS : sinal === "sempre" ? "+" : "";
  const cor = tom === "auto" && cents !== 0 ? (negativo ? "text-negative" : "text-positive") : "";

  return (
    <span className={["valor", VARIANTE[variante], cor, className].filter(Boolean).join(" ")}>
      {prefixo}
      <span className="sym">{simbolo}</span>
      {inteiro}
      {centavos && <span className="cts">{centavos}</span>}
    </span>
  );
}
