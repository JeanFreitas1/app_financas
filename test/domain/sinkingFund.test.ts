import { describe, it, expect } from "vitest";
import {
  nextMonthKey,
  planAutoContributions,
  summarizeSinkingFund,
  sumSinkingFundEntries,
} from "../../lib/domain/sinkingFund";

describe("nextMonthKey", () => {
  it("incrementa o mês e vira o ano", () => {
    expect(nextMonthKey("2026-01")).toBe("2026-02");
    expect(nextMonthKey("2026-12")).toBe("2027-01");
  });
});

describe("planAutoContributions", () => {
  const base = { lastAutoMonthKey: null, nowMonthKey: "2026-07", monthlyCents: 500, targetCents: 100000, currentCents: 0 };

  it("sem AUTO anterior gera desde o mês de criação (inclusive) até o mês corrente", () => {
    const plan = planAutoContributions({ ...base, createdAtMonthKey: "2026-05" });
    expect(plan).toEqual([
      { monthKey: "2026-05", amountCents: 500 },
      { monthKey: "2026-06", amountCents: 500 },
      { monthKey: "2026-07", amountCents: 500 },
    ]);
  });

  it("cap exato na meta: última contribuição é parcial (meta 1200, mensal 500 -> 500/500/200)", () => {
    const plan = planAutoContributions({
      createdAtMonthKey: "2026-01", lastAutoMonthKey: null, nowMonthKey: "2026-12",
      monthlyCents: 500, targetCents: 1200, currentCents: 0,
    });
    expect(plan).toEqual([
      { monthKey: "2026-01", amountCents: 500 },
      { monthKey: "2026-02", amountCents: 500 },
      { monthKey: "2026-03", amountCents: 200 },
    ]);
  });

  it("mensal 0 (pausada) -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-01", monthlyCents: 0 })).toEqual([]);
  });

  it("saldo >= meta -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-01", targetCents: 1000, currentCents: 1000 })).toEqual([]);
  });

  it("retoma do mês seguinte ao último AUTO (N meses atrasados de uma vez)", () => {
    const plan = planAutoContributions({ ...base, createdAtMonthKey: "2026-01", lastAutoMonthKey: "2026-03" });
    expect(plan.map((p) => p.monthKey)).toEqual(["2026-04", "2026-05", "2026-06", "2026-07"]);
  });

  it("último AUTO = mês corrente -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-01", lastAutoMonthKey: "2026-07" })).toEqual([]);
  });

  it("mês de criação no futuro -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-08" })).toEqual([]);
  });

  it("aporte manual alto reduz a próxima AUTO (cap via currentCents)", () => {
    const plan = planAutoContributions({
      createdAtMonthKey: "2026-01", lastAutoMonthKey: "2026-06", nowMonthKey: "2026-07",
      monthlyCents: 500, targetCents: 1200, currentCents: 1100,
    });
    expect(plan).toEqual([{ monthKey: "2026-07", amountCents: 100 }]);
  });
});

describe("summarizeSinkingFund", () => {
  it("pct com clamp em 100 e faltam 0 quando passa da meta", () => {
    const s = summarizeSinkingFund({ targetCents: 1000, currentCents: 1500, monthlyCents: 100 });
    expect(s).toEqual({ pct: 100, faltamCents: 0, status: "completa" });
  });
  it("status em-andamento e pct arredondado", () => {
    const s = summarizeSinkingFund({ targetCents: 1200, currentCents: 500, monthlyCents: 100 });
    expect(s.pct).toBe(42); // round(500/1200*100)
    expect(s.faltamCents).toBe(700);
    expect(s.status).toBe("em-andamento");
  });
  it("status pausada quando mensal 0 e ainda falta", () => {
    expect(summarizeSinkingFund({ targetCents: 1000, currentCents: 100, monthlyCents: 0 }).status).toBe("pausada");
  });
});

describe("sumSinkingFundEntries", () => {
  it("AUTO e CONTRIBUTION somam; WITHDRAWAL subtrai", () => {
    expect(sumSinkingFundEntries([
      { kind: "AUTO", amountCents: 500 },
      { kind: "CONTRIBUTION", amountCents: 300 },
      { kind: "WITHDRAWAL", amountCents: 200 },
    ])).toBe(600);
    expect(sumSinkingFundEntries([])).toBe(0);
  });
});
