import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { setCategoryBudget } from "../../lib/actions/budgets";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

describe("setCategoryBudget", () => {
  it("grava monthlyBudgetCents e 0 vira null", async () => {
    const cat = await withWorkspace(WS_A, (db) => db.category.create({ data: { name: "Mercado", type: "EXPENSE" } }));
    const res = await setCategoryBudget({ categoryId: cat.id, monthlyBudgetCents: 50000 });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.monthlyBudgetCents).toBe(50000);

    const res0 = await setCategoryBudget({ categoryId: cat.id, monthlyBudgetCents: 0 });
    expect(res0.ok).toBe(true);
    if (res0.ok) expect(res0.data.monthlyBudgetCents).toBeNull();
  });

  it("rejeita categoria de receita", async () => {
    const cat = await withWorkspace(WS_A, (db) => db.category.create({ data: { name: "Salário", type: "INCOME" } }));
    const res = await setCategoryBudget({ categoryId: cat.id, monthlyBudgetCents: 1000 });
    expect(res.ok).toBe(false);
  });

  it("rejeita categoria de outro espaço", async () => {
    const catB = await withWorkspace(WS_B, (db) => db.category.create({ data: { name: "X", type: "EXPENSE" } }));
    const res = await setCategoryBudget({ categoryId: catB.id, monthlyBudgetCents: 1000 });
    expect(res.ok).toBe(false);
  });
});
