import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { noonSP } from "../../lib/domain/recurrence";
import { todayInSP } from "../../lib/validation/_shared";
import { getBudgetOverview } from "../../lib/data/budgets";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("getBudgetOverview", () => {
  it("orçado/realizado/projetado por categoria (PENDING entra no projetado, não no realizado)", async () => {
    const month = todayInSP().slice(0, 7);
    const [y, m] = month.split("-").map(Number);

    const { mercado } = await withWorkspace(WS_A, async (db) => {
      const acc = await db.account.create({ data: { name: "Corrente", type: "CHECKING", openingBalanceCents: 0 } });
      const mercado = await db.category.create({ data: { name: "Mercado", type: "EXPENSE", monthlyBudgetCents: 80000 } });
      // realizado: 30000 CLEARED este mês
      await db.transaction.create({ data: { accountId: acc.id, categoryId: mercado.id, type: "EXPENSE", amountCents: 30000, date: noonSP(y, m, 10), status: "CLEARED" } });
      // pendente: 20000 PENDING este mês (entra só no projetado)
      await db.transaction.create({ data: { accountId: acc.id, categoryId: mercado.id, type: "EXPENSE", amountCents: 20000, date: noonSP(y, m, 15), status: "PENDING" } });
      // categoria de despesa SEM gasto e SEM orçamento (deve aparecer mesmo assim)
      await db.category.create({ data: { name: "Lazer", type: "EXPENSE" } });
      return { mercado };
    });

    const rows = await getBudgetOverview(WS_A, month);
    const merc = rows.find((r) => r.categoryId === mercado.id);
    expect(merc).toBeTruthy();
    expect(merc!.orcadoCents).toBe(80000);
    expect(merc!.realizadoCents).toBe(30000);
    expect(merc!.projetadoCents).toBe(50000);

    // categoria sem gasto/sem orçamento aparece (base da query é Category, não Transaction)
    expect(rows.some((r) => r.name === "Lazer" && r.orcadoCents === 0 && r.realizadoCents === 0)).toBe(true);
    // categoria de receita NÃO aparece
    await withWorkspace(WS_A, (db) => db.category.create({ data: { name: "Salário", type: "INCOME" } }));
    const rows2 = await getBudgetOverview(WS_A, month);
    expect(rows2.some((r) => r.name === "Salário")).toBe(false);
  });
});
