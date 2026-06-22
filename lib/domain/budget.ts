export type BudgetStatus = "none" | "ok" | "warn" | "over";

/**
 * Deriva os números de exibição de uma linha de orçamento (puro).
 * - orçado=0 → "none" (categoria sem orçamento; sem barra).
 * - over: realizado já passou do orçado. warn: projetado >= orçado (mas não over). ok: caso contrário.
 * - pct/projetadoPct: arredondados e limitados a [0,100] (a barra não passa de 100; o status comunica o estouro).
 */
export function summarizeBudgetRow(input: {
  orcadoCents: number;
  realizadoCents: number;
  projetadoCents: number;
}): { pct: number; projetadoPct: number; restanteCents: number; status: BudgetStatus } {
  const { orcadoCents, realizadoCents, projetadoCents } = input;
  if (orcadoCents <= 0) {
    return { pct: 0, projetadoPct: 0, restanteCents: 0, status: "none" };
  }
  const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const pct = clampPct((realizadoCents / orcadoCents) * 100);
  const projetadoPct = clampPct((projetadoCents / orcadoCents) * 100);
  const restanteCents = orcadoCents - realizadoCents;
  const status: BudgetStatus =
    realizadoCents > orcadoCents ? "over" : projetadoCents >= orcadoCents ? "warn" : "ok";
  return { pct, projetadoPct, restanteCents, status };
}
