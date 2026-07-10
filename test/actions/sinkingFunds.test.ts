import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import {
  createSinkingFund,
  updateSinkingFund,
  deleteSinkingFund,
  contributeSinkingFund,
  withdrawSinkingFund,
} from "../../lib/actions/sinkingFunds";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

function entriesOf(fundId: string) {
  return withWorkspace(WS_A, (db) => db.sinkingFundEntry.findMany({ where: { fundId } }));
}

describe("createSinkingFund", () => {
  it("cria sem initialCents -> 0 entries", async () => {
    const res = await createSinkingFund({ name: "IPVA", targetCents: 120000, monthlyContributionCents: 10000 });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.name).toBe("IPVA");
    expect(await entriesOf(res.data.id)).toHaveLength(0);
  });

  it("cria com initialCents -> entry CONTRIBUTION na mesma transação", async () => {
    const res = await createSinkingFund({
      name: "Seguro", targetCents: 200000, monthlyContributionCents: 5000,
      dueDate: "2027-03-10", initialCents: 30000,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    const entries = await entriesOf(res.data.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "CONTRIBUTION", amountCents: 30000, monthKey: null });
  });

  it("meta <= 0 barrada pelo zod", async () => {
    const res = await createSinkingFund({ name: "X", targetCents: 0, monthlyContributionCents: 0 });
    expect(res.ok).toBe(false);
  });
});

describe("contributeSinkingFund / withdrawSinkingFund", () => {
  it("aporte manual pode ultrapassar a meta", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0 });
    if (!f.ok) throw new Error("ok");
    const res = await contributeSinkingFund({ id: f.data.id, amountCents: 1500 });
    expect(res.ok).toBe(true);
  });

  it("resgate acima do saldo -> erro e saldo não muda", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0, initialCents: 500 });
    if (!f.ok) throw new Error("ok");
    const res = await withdrawSinkingFund({ id: f.data.id, amountCents: 600 });
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("era pra falhar");
    expect(res.error.message).toBe("Saldo insuficiente na caixinha");
    expect(await entriesOf(f.data.id)).toHaveLength(1); // só o depósito inicial
  });

  it("resgate válido cria WITHDRAWAL com monthKey null", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0, initialCents: 500 });
    if (!f.ok) throw new Error("ok");
    const res = await withdrawSinkingFund({ id: f.data.id, amountCents: 500 });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toMatchObject({ kind: "WITHDRAWAL", amountCents: 500, monthKey: null });
  });

  it("valor 0/negativo barrado pelo zod", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0 });
    if (!f.ok) throw new Error("ok");
    expect((await contributeSinkingFund({ id: f.data.id, amountCents: 0 })).ok).toBe(false);
  });
});

describe("updateSinkingFund", () => {
  it("mensal -> 0 pausa; campos undefined não tocam; dueDate null limpa", async () => {
    const f = await createSinkingFund({
      name: "F", targetCents: 1000, monthlyContributionCents: 100, dueDate: "2027-01-10",
    });
    if (!f.ok) throw new Error("ok");
    const res = await updateSinkingFund({ id: f.data.id, monthlyContributionCents: 0, dueDate: null });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.monthlyContributionCents).toBe(0);
    expect(res.data.dueDate).toBeNull();
    expect(res.data.name).toBe("F"); // não tocado
    expect(res.data.targetCents).toBe(1000); // não tocado
  });

  it("meta reduzida abaixo do saldo é permitida (caixinha fica completa)", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 100000, monthlyContributionCents: 0, initialCents: 5000 });
    if (!f.ok) throw new Error("ok");
    const res = await updateSinkingFund({ id: f.data.id, targetCents: 4000 });
    expect(res.ok).toBe(true);
  });
});

describe("deleteSinkingFund", () => {
  it("delete apaga entries via cascade", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0, initialCents: 500 });
    if (!f.ok) throw new Error("ok");
    const res = await deleteSinkingFund({ id: f.data.id });
    expect(res.ok).toBe(true);
    expect(await entriesOf(f.data.id)).toHaveLength(0);
    const funds = await withWorkspace(WS_A, (db) => db.sinkingFund.findMany());
    expect(funds).toHaveLength(0);
  });
});

describe("cross-workspace", () => {
  it("caixinha de outro espaço -> ok:false (não vaza existência)", async () => {
    const fundB = await withWorkspace(WS_B, (db) =>
      db.sinkingFund.create({ data: { name: "B", targetCents: 1000, monthlyContributionCents: 0 } }));
    expect((await contributeSinkingFund({ id: fundB.id, amountCents: 100 })).ok).toBe(false);
    expect((await withdrawSinkingFund({ id: fundB.id, amountCents: 100 })).ok).toBe(false);
    expect((await updateSinkingFund({ id: fundB.id, name: "hack" })).ok).toBe(false);
    expect((await deleteSinkingFund({ id: fundB.id })).ok).toBe(false);
  });
});
