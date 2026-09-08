import { isoDaySP } from "../date";

export function groupByDay<T extends { date: Date }>(
  items: T[]
): Array<{ day: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const it of [...items].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  )) {
    const day = isoDaySP(it.date);
    let arr = map.get(day);
    if (!arr) map.set(day, (arr = []));
    arr.push(it);
  }
  return [...map.entries()].map(([day, items]) => ({ day, items }));
}
