export type PendingDelta = { date: Date; deltaCents: number };
export type MonthlyPoint = { month: string; balanceCents: number };

/** "YYYY-MM" na data SP (datas vêm a meio-dia SP → getUTC* = data SP). */
export function monthKeyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** N chaves de mês a partir de hoje (inclui o mês atual). `todaySP` = "YYYY-MM-DD". */
export function nextMonthKeys(todaySP: string, months: number): string[] {
  const [y, m] = todaySP.split("-").map(Number);
  const out: string[] = [];
  let yy = y;
  let mm = m; // 1-12
  for (let i = 0; i < months; i++) {
    out.push(`${yy}-${String(mm).padStart(2, "0")}`);
    mm++;
    if (mm > 12) { mm = 1; yy++; }
  }
  return out;
}

/** Saldo acumulado no fim de cada mês: consolidado + Σ(deltas com mês <= mês do ponto). */
export function monthlyProjection(consolidadoNow: number, deltas: PendingDelta[], monthKeys: string[]): MonthlyPoint[] {
  return monthKeys.map((mk) => {
    const sum = deltas.reduce((s, d) => (monthKeyOf(d.date) <= mk ? s + d.deltaCents : s), 0);
    return { month: mk, balanceCents: consolidadoNow + sum };
  });
}
