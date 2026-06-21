import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { createRecurringRule, updateRecurringRule, deleteRecurringRule, confirmPending } from "../../lib/actions/recurring";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

async function makeAccount() {
  return withWorkspace(WS_A, (db) => db.account.create({ data: { name: "Conta", type: "CHECKING" } }));
}

describe("createRecurringRule", () => {
  it("cria a regra (derivando flags do kind) e já materializa ocorrências PENDING", async () => {
    const acc = await makeAccount();
    const res = await createRecurringRule({
      name: "Aluguel", accountId: acc.id, type: "EXPENSE", amountCents: 120000,
      kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: todayInSP(),
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.autoPost).toBe(false);
    expect(res.data.isEstimate).toBe(false);

    const pending = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: res.data.id, status: "PENDING" } }));
    expect(pending).toBeGreaterThanOrEqual(12);
  });

  it("AUTOMATICA → autoPost=true, isEstimate=false", async () => {
    const acc = await makeAccount();
    const res = await createRecurringRule({
      name: "Salário", accountId: acc.id, type: "INCOME", amountCents: 500000,
      kind: "AUTOMATICA", frequency: "MONTHLY", dayOfMonth: 5, startDate: todayInSP(),
    });
    expect(res.ok && res.data.autoPost).toBe(true);
    expect(res.ok && res.data.isEstimate).toBe(false);
  });
});

describe("updateRecurringRule — reconciliação", () => {
  it("muda o valor, regenera PENDING e mantém CLEARED como histórico", async () => {
    const acc = await makeAccount();
    const created = await createRecurringRule({
      name: "Aluguel", accountId: acc.id, type: "EXPENSE", amountCents: 120000,
      kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: todayInSP(),
    });
    if (!created.ok) throw new Error("ok");
    // Marca uma ocorrência como CLEARED (histórico)
    const one = await withWorkspace(WS_A, (db) =>
      db.transaction.findFirst({ where: { recurringRuleId: created.data.id } }));
    await withWorkspace(WS_A, (db) =>
      db.transaction.update({ where: { id: one!.id }, data: { status: "CLEARED", amountCents: 120000 } }));

    const upd = await updateRecurringRule({ id: created.data.id, amountCents: 150000 });
    expect(upd.ok).toBe(true);

    // A CLEARED sobreviveu com o valor antigo
    const histor = await withWorkspace(WS_A, (db) => db.transaction.findUnique({ where: { id: one!.id } }));
    expect(histor?.status).toBe("CLEARED");
    expect(histor?.amountCents).toBe(120000);

    // As PENDING foram regeneradas com o valor novo
    const pendings = await withWorkspace(WS_A, (db) =>
      db.transaction.findMany({ where: { recurringRuleId: created.data.id, status: "PENDING" } }));
    expect(pendings.length).toBeGreaterThan(0);
    expect(pendings.every((t) => t.amountCents === 150000)).toBe(true);
  });
});

describe("deleteRecurringRule — preserva histórico", () => {
  it("desvincula CLEARED (recurringRuleId=null), apaga PENDING e a regra", async () => {
    const acc = await makeAccount();
    const created = await createRecurringRule({
      name: "Aluguel", accountId: acc.id, type: "EXPENSE", amountCents: 120000,
      kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: todayInSP(),
    });
    if (!created.ok) throw new Error("ok");
    const one = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { recurringRuleId: created.data.id } }));
    await withWorkspace(WS_A, (db) => db.transaction.update({ where: { id: one!.id }, data: { status: "CLEARED" } }));

    const del = await deleteRecurringRule({ id: created.data.id });
    expect(del.ok).toBe(true);

    const histor = await withWorkspace(WS_A, (db) => db.transaction.findUnique({ where: { id: one!.id } }));
    expect(histor).not.toBeNull();
    expect(histor?.recurringRuleId).toBeNull();

    const rule = await withWorkspace(WS_A, (db) => db.recurringRule.findUnique({ where: { id: created.data.id } }));
    expect(rule).toBeNull();
    const pendingLeft = await withWorkspace(WS_A, (db) => db.transaction.count({ where: { status: "PENDING" } }));
    expect(pendingLeft).toBe(0);
  });
});

describe("confirmPending", () => {
  it("vira CLEARED e ajusta o valor quando finalAmountCents é passado", async () => {
    const acc = await makeAccount();
    const tx = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 18000, date: new Date(), status: "PENDING" } }));
    const res = await confirmPending({ id: tx.id, finalAmountCents: 21500 });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.status).toBe("CLEARED");
    expect(res.data.amountCents).toBe(21500);
  });

  it("rejeita confirmar algo que já está CLEARED", async () => {
    const acc = await makeAccount();
    const tx = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 100, date: new Date(), status: "CLEARED" } }));
    const res = await confirmPending({ id: tx.id });
    expect(res.ok).toBe(false);
  });
});
