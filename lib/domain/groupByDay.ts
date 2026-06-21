const SP_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function spDayKey(d: Date): string {
  return SP_DAY.format(d); // "YYYY-MM-DD"
}

export function groupByDay<T extends { date: Date }>(
  items: T[]
): Array<{ day: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const it of [...items].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  )) {
    const day = spDayKey(it.date);
    let arr = map.get(day);
    if (!arr) map.set(day, (arr = []));
    arr.push(it);
  }
  return [...map.entries()].map(([day, items]) => ({ day, items }));
}
