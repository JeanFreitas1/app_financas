import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";
import { getProjection, getBalanceWithForecast, getCashflow, getCategorySpend, getUpcoming, getPendingToConfirm } from "../../lib/data/projection";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function seedAccountWithOpening(openingBalanceCents: number) {
  return withWorkspace(WS_A, (db) => db.account.create({ data: { name: "C", type: "CHECKING", openingBalanceCents } }));
}

function plusDays(n: number): Date {
  return new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() + n * 86_400_000);
}

function firstOfThisMonthSP(): Date {
  return new Date(todayInSP().slice(0, 7) + "-01T12:00:00-03:00");
}

describe("getBalanceWithForecast", () => {
  it("previstoFimMes = consolidado + PENDING até o fim do mês atual", async () => {
    const acc = await seedAccountWithOpening(100000); // R$1000 consolidado
    // PENDING ancorada no dia 1 do mês atual (SP) → garantidamente dentro do mês corrente
    await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 30000, date: firstOfThisMonthSP(), status: "PENDING" } }));
    // caixinha com 10000 reservados -> disponível desconta; previsto/consolidado não mudam
    const fund = await withWorkspace(WS_A, (db) =>
      db.sinkingFund.create({ data: { name: "IPVA", targetCents: 100000, monthlyContributionCents: 0 } }));
    await withWorkspace(WS_A, (db) =>
      db.sinkingFundEntry.create({ data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: 10000 } }));
    const r = await getBalanceWithForecast(WS_A);
    expect(r.consolidado).toBe(100000);   // só CLEARED
    expect(r.previstoFimMes).toBe(70000); // 100000 − 30000 (PENDING do mês)
    expect(r.disponivel).toBe(90000); // 100000 − 0 faturas − 10000 reservado
  });
});

describe("getProjection", () => {
  it("retorna 12 pontos mês a mês começando no mês atual", async () => {
    await seedAccountWithOpening(0);
    const pts = await getProjection(WS_A);
    expect(pts).toHaveLength(12);
    expect(pts[0].month).toBe(todayInSP().slice(0, 7));
  });
});

describe("getUpcoming / getPendingToConfirm", () => {
  it("upcoming traz PENDING futura; pending-to-confirm traz PENDING vencida", async () => {
    const acc = await seedAccountWithOpening(0);
    await withWorkspace(WS_A, (db) =>
      db.transaction.createMany({
        data: [
          { accountId: acc.id, type: "EXPENSE", amountCents: 1000, date: plusDays(3), status: "PENDING", description: "futura" },
          { accountId: acc.id, type: "EXPENSE", amountCents: 2000, date: plusDays(-1), status: "PENDING", description: "vencida" },
          { accountId: acc.id, type: "EXPENSE", amountCents: 3000, date: plusDays(-2), status: "CLEARED", description: "passada ok" },
        ],
      }));
    const up = await getUpcoming(WS_A, 30);
    expect(up.map((x) => x.description)).toContain("futura");
    expect(up.map((x) => x.description)).not.toContain("vencida");

    const pend = await getPendingToConfirm(WS_A);
    expect(pend.map((x) => x.description)).toContain("vencida");
    expect(pend.every((x) => typeof x.isEstimate === "boolean")).toBe(true);
  });
});

describe("getCashflow / getCategorySpend", () => {
  it("somam só CLEARED do mês corrente, por tipo e por categoria (PENDING não conta)", async () => {
    const acc = await seedAccountWithOpening(0);
    const cat = await withWorkspace(WS_A, (db) =>
      db.category.create({ data: { name: "Alimentação", type: "EXPENSE", icon: "🍽️", color: "#ef4444" } }));
    const day5 = new Date(todayInSP().slice(0, 7) + "-05T12:00:00-03:00"); // dia 5 do mês atual
    await withWorkspace(WS_A, (db) =>
      db.transaction.createMany({
        data: [
          { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 5000, date: day5, status: "CLEARED" },
          { accountId: acc.id, type: "INCOME", amountCents: 20000, date: day5, status: "CLEARED" },
          { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 9999, date: day5, status: "PENDING" }, // não conta
        ],
      }));

    const cf = await getCashflow(WS_A);
    expect(cf.receita).toBe(20000);
    expect(cf.despesa).toBe(5000);

    const spend = await getCategorySpend(WS_A);
    expect(spend).toHaveLength(1);
    expect(spend[0].name).toBe("Alimentação");
    expect(spend[0].totalCents).toBe(5000);
  });
});
