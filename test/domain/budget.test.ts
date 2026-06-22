import { describe, it, expect } from "vitest";
import { summarizeBudgetRow } from "../../lib/domain/budget";

describe("summarizeBudgetRow", () => {
  it("sem orçamento (orçado=0) → status none, tudo zero", () => {
    expect(summarizeBudgetRow({ orcadoCents: 0, realizadoCents: 5000, projetadoCents: 5000 })).toEqual({
      pct: 0,
      projetadoPct: 0,
      restanteCents: 0,
      status: "none",
    });
  });
  it("dentro do orçamento → ok, pct e restante corretos", () => {
    expect(summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 3000, projetadoCents: 5000 })).toEqual({
      pct: 30,
      projetadoPct: 50,
      restanteCents: 7000,
      status: "ok",
    });
  });
  it("projeção alcança/ultrapassa o orçamento (mas ainda não estourou) → warn, projetadoPct clamp 100", () => {
    const r = summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 3000, projetadoCents: 12000 });
    expect(r.status).toBe("warn");
    expect(r.pct).toBe(30);
    expect(r.projetadoPct).toBe(100);
  });
  it("realizado já passou do orçamento → over, pct clamp 100, restante negativo", () => {
    const r = summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 13000, projetadoCents: 13000 });
    expect(r.status).toBe("over");
    expect(r.pct).toBe(100);
    expect(r.restanteCents).toBe(-3000);
  });
  it("exatamente no orçamento → warn (projetado >= orçado, não over)", () => {
    expect(summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 10000, projetadoCents: 10000 }).status).toBe("warn");
  });
});
