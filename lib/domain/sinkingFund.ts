export type PlannedContribution = { monthKey: string; amountCents: number };
export type SinkingFundStatus = "completa" | "em-andamento" | "pausada";

/** "2026-12" -> "2027-01". Aritmética pura de "YYYY-MM" — sem Date, sem fuso. */
export function nextMonthKey(mk: string): string {
  const [y, m] = mk.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Plano de contribuições AUTO pendentes: de max(mês de criação, mês seguinte ao
 * último AUTO) até nowMonthKey inclusive; cada mês contribui
 * min(mensal, max(0, meta − acumulado)) — a última é parcial pra fechar exato.
 * Aportes/resgates manuais entram via currentCents (saldo real no momento da geração).
 */
export function planAutoContributions(input: {
  createdAtMonthKey: string;
  lastAutoMonthKey: string | null;
  nowMonthKey: string;
  monthlyCents: number;
  targetCents: number;
  currentCents: number;
}): PlannedContribution[] {
  const { createdAtMonthKey, lastAutoMonthKey, nowMonthKey, monthlyCents, targetCents } = input;
  if (monthlyCents <= 0) return [];
  let cursor = lastAutoMonthKey ? nextMonthKey(lastAutoMonthKey) : createdAtMonthKey;
  if (cursor < createdAtMonthKey) cursor = createdAtMonthKey;
  const out: PlannedContribution[] = [];
  let acc = input.currentCents;
  while (cursor <= nowMonthKey) {
    const amountCents = Math.min(monthlyCents, Math.max(0, targetCents - acc));
    if (amountCents <= 0) break; // meta atingida — meses seguintes seriam 0
    out.push({ monthKey: cursor, amountCents });
    acc += amountCents;
    cursor = nextMonthKey(cursor);
  }
  return out;
}

export function summarizeSinkingFund(input: {
  targetCents: number;
  currentCents: number;
  monthlyCents: number;
}): { pct: number; faltamCents: number; status: SinkingFundStatus } {
  const pct = Math.min(100, Math.max(0, Math.round((input.currentCents / input.targetCents) * 100)));
  const faltamCents = Math.max(0, input.targetCents - input.currentCents);
  const status: SinkingFundStatus =
    input.currentCents >= input.targetCents ? "completa" : input.monthlyCents === 0 ? "pausada" : "em-andamento";
  return { pct, faltamCents, status };
}

/** Saldo da caixinha = signed-SUM do ledger (mesma regra do SQL da camada de dados). */
export function sumSinkingFundEntries(
  entries: Array<{ kind: "AUTO" | "CONTRIBUTION" | "WITHDRAWAL"; amountCents: number }>,
): number {
  return entries.reduce((s, e) => s + (e.kind === "WITHDRAWAL" ? -e.amountCents : e.amountCents), 0);
}
