import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";
import { noonSP, addMonths } from "../../lib/domain/recurrence";
import { monthKeyOf } from "../../lib/domain/projection";
import { nextMonthKey } from "../../lib/domain/sinkingFund";
import { ensureSinkingFundContributions } from "../../lib/sinkingFund/generate";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

const nowMonth = () => todayInSP().slice(0, 7);

/** createdAt N meses atrás, dia 15 a meio-dia SP (longe de viradas de mês). */
function monthsAgoNoonSP(n: number): Date {
  const [y, m] = todayInSP().split("-").map(Number);
  return addMonths(noonSP(y, m, 15), -n);
}

function seedFund(ws: string, data: { name: string; targetCents: number; monthlyContributionCents: number; createdAt?: Date; initialCents?: number }) {
  return withWorkspace(ws, async (db) => {
    const fund = await db.sinkingFund.create({
      data: {
        name: data.name,
        targetCents: data.targetCents,
        monthlyContributionCents: data.monthlyContributionCents,
        ...(data.createdAt ? { createdAt: data.createdAt } : {}),
      },
    });
    if (data.initialCents) {
      await db.sinkingFundEntry.create({ data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: data.initialCents } });
    }
    return fund;
  });
}

function autosOf(ws: string, fundId: string) {
  return withWorkspace(ws, (db) =>
    db.sinkingFundEntry.findMany({ where: { fundId, kind: "AUTO" }, orderBy: { monthKey: "asc" } }));
}

describe("ensureSinkingFundContributions", () => {
  it("materializa N meses atrasados desde o mês de criação; rodar 2x não duplica", async () => {
    const created = monthsAgoNoonSP(2);
    const f = await seedFund(WS_A, { name: "IPVA", targetCents: 120000, monthlyContributionCents: 10000, createdAt: created });

    await ensureSinkingFundContributions(WS_A);
    const mk0 = monthKeyOf(created);
    let autos = await autosOf(WS_A, f.id);
    expect(autos.map((e) => e.monthKey)).toEqual([mk0, nextMonthKey(mk0), nowMonth()]);
    expect(autos.every((e) => e.amountCents === 10000)).toBe(true);

    await ensureSinkingFundContributions(WS_A); // idempotente (unique + skipDuplicates)
    autos = await autosOf(WS_A, f.id);
    expect(autos).toHaveLength(3);
  });

  it("para na meta com última parcial (meta 2500, mensal 1000 -> 1000/1000/500)", async () => {
    const f = await seedFund(WS_A, { name: "Cap", targetCents: 2500, monthlyContributionCents: 1000, createdAt: monthsAgoNoonSP(4) });
    await ensureSinkingFundContributions(WS_A);
    const autos = await autosOf(WS_A, f.id);
    expect(autos.map((e) => e.amountCents)).toEqual([1000, 1000, 500]);
    await ensureSinkingFundContributions(WS_A); // cheia — nada novo
    expect(await autosOf(WS_A, f.id)).toHaveLength(3);
  });

  it("gera para várias caixinhas; não gera p/ cheia nem pausada", async () => {
    const ativa = await seedFund(WS_A, { name: "Ativa", targetCents: 100000, monthlyContributionCents: 500 });
    const cheia = await seedFund(WS_A, { name: "Cheia", targetCents: 1000, monthlyContributionCents: 500, initialCents: 1000 });
    const pausada = await seedFund(WS_A, { name: "Pausada", targetCents: 100000, monthlyContributionCents: 0 });
    await ensureSinkingFundContributions(WS_A);
    expect(await autosOf(WS_A, ativa.id)).toHaveLength(1); // mês de criação conta
    expect(await autosOf(WS_A, cheia.id)).toHaveLength(0);
    expect(await autosOf(WS_A, pausada.id)).toHaveLength(0);
  });

  it("não vaza entre workspaces", async () => {
    const fb = await seedFund(WS_B, { name: "B", targetCents: 100000, monthlyContributionCents: 500 });
    await ensureSinkingFundContributions(WS_A); // roda no A — não pode tocar o B
    expect(await autosOf(WS_B, fb.id)).toHaveLength(0);
    await ensureSinkingFundContributions(WS_B);
    expect(await autosOf(WS_B, fb.id)).toHaveLength(1);
  });
});
