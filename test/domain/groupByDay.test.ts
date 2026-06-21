import { describe, it, expect } from "vitest";
import { groupByDay } from "../../lib/domain/groupByDay";

describe("groupByDay", () => {
  it("agrupa por dia (desc)", () => {
    const g = groupByDay([
      { date: new Date("2026-06-20T13:00:00Z") },
      { date: new Date("2026-06-19T13:00:00Z") },
      { date: new Date("2026-06-20T23:00:00Z") },
    ]);
    expect(g.map((x) => x.day)).toEqual(["2026-06-20", "2026-06-19"]);
    expect(g[0].items.length).toBe(2);
  });

  it("usa o dia em America/Sao_Paulo, não UTC (virada da meia-noite)", () => {
    // 2026-06-21T02:00:00Z = 2026-06-20 23:00 em SP → dia SP é 20, não 21
    const g = groupByDay([{ date: new Date("2026-06-21T02:00:00Z") }]);
    expect(g[0].day).toBe("2026-06-20");
  });
});
