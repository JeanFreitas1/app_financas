/**
 * A marca: um quadrado cobalto com duas barras de extrato (uma cheia, uma curta),
 * ao lado do nome. Aparece no trilho, no header do celular e nas telas fora do app.
 * `tom="rail"` inverte o texto para o marinho do trilho.
 */
export function Marca({ tom = "papel", className }: { tom?: "papel" | "rail"; className?: string }) {
  return (
    <span className={["inline-flex items-center gap-2.5", className].filter(Boolean).join(" ")}>
      <span
        aria-hidden="true"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-[7px] bg-primary"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="var(--primary-foreground)" strokeWidth={2.4} strokeLinecap="round">
          <path d="M3 5h10" />
          <path d="M3 11h6" />
        </svg>
      </span>
      <span
        className={`text-[15px] font-semibold tracking-[-0.02em] ${tom === "rail" ? "text-rail-foreground" : "text-foreground"}`}
      >
        Finanças
      </span>
    </span>
  );
}
