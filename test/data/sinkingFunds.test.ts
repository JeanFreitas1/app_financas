import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { getSinkingFunds, reservedCentsWith, getSinkingFundEntries } from "../../lib/data/sinkingFunds";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function seedFund(ws: string, name: string, createdAt?: Date) {
  return withWorkspace(ws, (db) =>
    db.sinkingFund.create({
      data: { name, targetCents: 100000, monthlyContributionCents: 1000, ...(createdAt ? { createdAt } : {}) },
    }));
}

describe("getSinkingFunds (saldo por signed-SUM)", () => {
  it("AUTO e CONTRIBUTION somam, WITHDRAWAL subtrai; caixinha sem entries = 0; ordena por createdAt asc", async () => {
    const f1 = await seedFund(WS_A, "Primeira", new Date("2026-01-10T15:00:00Z"));
    const f2 = await seedFund(WS_A, "Segunda", new Date("2026-03-10T15:00:00Z"));
    await withWorkspace(WS_A, async (db) => {
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "AUTO", amountCents: 500, monthKey: "2026-01" } });
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "CONTRIBUTION", amountCents: 300 } });
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "WITHDRAWAL", amountCents: 200 } });
    });
    const funds = await getSinkingFunds(WS_A);
    expect(funds.map((f) => f.name)).toEqual(["Primeira", "Segunda"]);
    expect(funds[0].currentCents).toBe(600);
    expect(funds[1].currentCents).toBe(0);
  });

  it("não vaza entre workspaces", async () => {
    await seedFund(WS_B, "DoB");
    expect(await getSinkingFunds(WS_A)).toHaveLength(0);
  });
});

describe("reservedCentsWith", () => {
  it("soma os saldos de todas as caixinhas do espaço (e só dele)", async () => {
    const f1 = await seedFund(WS_A, "A1");
    const f2 = await seedFund(WS_A, "A2");
    const fb = await seedFund(WS_B, "B1");
    await withWorkspace(WS_A, async (db) => {
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "CONTRIBUTION", amountCents: 1000 } });
      await db.sinkingFundEntry.create({ data: { fundId: f2.id, kind: "CONTRIBUTION", amountCents: 500 } });
      await db.sinkingFundEntry.create({ data: { fundId: f2.id, kind: "WITHDRAWAL", amountCents: 200 } });
    });
    await withWorkspace(WS_B, (db) =>
      db.sinkingFundEntry.create({ data: { fundId: fb.id, kind: "CONTRIBUTION", amountCents: 9999 } }));
    expect(await withWorkspace(WS_A, (db) => reservedCentsWith(db, WS_A))).toBe(1300);
    expect(await withWorkspace(WS_B, (db) => reservedCentsWith(db, WS_B))).toBe(9999);
  });

  it("espaço sem entries -> 0", async () => {
    expect(await withWorkspace(WS_A, (db) => reservedCentsWith(db, WS_A))).toBe(0);
  });
});

describe("getSinkingFundEntries", () => {
  it("extrato só do fund, mais recente primeiro", async () => {
    const f1 = await seedFund(WS_A, "F1");
    const f2 = await seedFund(WS_A, "F2");
    await withWorkspace(WS_A, async (db) => {
      await db.sinkingFundEntry.create({
        data: { fundId: f1.id, kind: "AUTO", amountCents: 100, monthKey: "2026-06", createdAt: new Date("2026-06-01T15:00:00Z") } });
      await db.sinkingFundEntry.create({
        data: { fundId: f1.id, kind: "CONTRIBUTION", amountCents: 200, createdAt: new Date("2026-07-01T15:00:00Z") } });
      await db.sinkingFundEntry.create({ data: { fundId: f2.id, kind: "CONTRIBUTION", amountCents: 999 } });
    });
    const entries = await getSinkingFundEntries(WS_A, f1.id);
    expect(entries.map((e) => e.amountCents)).toEqual([200, 100]); // desc
  });
});
