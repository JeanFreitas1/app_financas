import { describe, it, expect } from "vitest";
import { groupByDay } from "../../lib/domain/groupByDay";
describe("groupByDay", () => {
  it("agrupa por dia (desc)", () => {
    const g = groupByDay([{ date: new Date("2026-06-20T10:00:00Z") }, { date: new Date("2026-06-19T10:00:00Z") }, { date: new Date("2026-06-20T20:00:00Z") }]);
    expect(g.map((x) => x.day)).toEqual(["2026-06-20", "2026-06-19"]);
    expect(g[0].items.length).toBe(2);
  });
});
