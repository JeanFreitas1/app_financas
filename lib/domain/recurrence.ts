export type Frequency = "WEEKLY" | "MONTHLY" | "YEARLY";

export type RuleForGen = {
  frequency: Frequency;
  dayOfMonth: number | null;
  startDate: Date;
  endDate: Date | null;
};

const DAY_MS = 86_400_000;

/** Date a meio-dia America/Sao_Paulo. Invariante: getUTC* devolvem a data SP. */
export function noonSP(year: number, month1: number, day: number): Date {
  const mm = String(month1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return new Date(`${year}-${mm}-${dd}T12:00:00-03:00`);
}

/** Último dia do mês (month1: 1-12). */
export function lastDayOfMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** SP não tem DST → somar dias é seguro com aritmética de ms. */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

/** Soma meses preservando o dia (clamp pro último dia do mês destino). */
export function addMonths(d: Date, n: number): Date {
  const y = d.getUTCFullYear();
  const m0 = d.getUTCMonth(); // 0-11
  const day = d.getUTCDate();
  const total = m0 + n;
  const ny = y + Math.floor(total / 12);
  const nm1 = (((total % 12) + 12) % 12) + 1; // 1-12
  const clampedDay = Math.min(day, lastDayOfMonth(ny, nm1));
  return noonSP(ny, nm1, clampedDay);
}

/** Datas de ocorrência em [fromInclusive, toInclusive], ancoradas no startDate da regra. */
export function occurrenceDates(rule: RuleForGen, fromInclusive: Date, toInclusive: Date): Date[] {
  const out: Date[] = [];
  const start = rule.startDate;
  const end = rule.endDate;
  if (fromInclusive > toInclusive) return out;

  if (rule.frequency === "WEEKLY") {
    let d = new Date(start.getTime());
    while (d < fromInclusive) d = addDays(d, 7);
    for (; d <= toInclusive; d = addDays(d, 7)) {
      if (d < start) continue;
      if (end && d > end) break;
      out.push(d);
    }
    return out;
  }

  const anchorDay = rule.dayOfMonth ?? start.getUTCDate();

  if (rule.frequency === "MONTHLY") {
    let y = fromInclusive.getUTCFullYear();
    let m = fromInclusive.getUTCMonth(); // 0-11
    // limite de segurança (janela nunca passa de ~12 meses, mas evita loop infinito)
    for (let i = 0; i < 600; i++) {
      const day = Math.min(anchorDay, lastDayOfMonth(y, m + 1));
      const d = noonSP(y, m + 1, day);
      if (d > toInclusive) break;
      if (d >= fromInclusive && d >= start && (!end || d <= end)) out.push(d);
      m++;
      if (m > 11) { m = 0; y++; }
    }
    return out;
  }

  // YEARLY — mês fixo do startDate
  const month1 = start.getUTCMonth() + 1;
  let y = fromInclusive.getUTCFullYear();
  for (let i = 0; i < 200; i++) {
    const day = Math.min(anchorDay, lastDayOfMonth(y, month1));
    const d = noonSP(y, month1, day);
    if (d > toInclusive) break;
    if (d >= fromInclusive && d >= start && (!end || d <= end)) out.push(d);
    y++;
  }
  return out;
}
