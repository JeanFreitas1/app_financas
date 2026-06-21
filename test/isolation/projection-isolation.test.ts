import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";
import { getProjection, getBalanceWithForecast, getCashflow } from "../../lib/data/projection";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("isolamento da camada de projeção", () => {
  it("dados de WS_B não vazam para WS_A em getProjection/getBalanceWithForecast/getCashflow", async () => {
    // Âncora temporal: dia 1 do mês atual ao meio-dia SP
    const firstOfMonth = new Date(todayInSP().slice(0, 7) + "-01T12:00:00-03:00");

    // Seed em WS_B: conta com saldo, uma CLEARED e uma PENDING no mês corrente
    const accB = await withWorkspace(WS_B, (db) =>
      db.account.create({
        data: { name: "Conta B", type: "CHECKING", openingBalanceCents: 500000 },
      }),
    );
    await withWorkspace(WS_B, (db) =>
      db.transaction.createMany({
        data: [
          {
            accountId: accB.id,
            type: "EXPENSE",
            amountCents: 15000,
            date: firstOfMonth,
            status: "CLEARED",
          },
          {
            accountId: accB.id,
            type: "EXPENSE",
            amountCents: 20000,
            date: firstOfMonth,
            status: "PENDING",
          },
        ],
      }),
    );

    // Prova que WS_B tem dados reais (o banco não está vazio — os zeros de WS_A são isolamento, não banco vazio)
    const bForecast = await getBalanceWithForecast(WS_B);
    expect(bForecast.consolidado).toBe(500000 - 15000); // openingBalance − CLEARED EXPENSE
    expect(bForecast.previstoFimMes).toBe(500000 - 15000 - 20000); // − PENDING do mês

    // WS_A não tem contas nem transações: todos os valores devem ser zero
    const aForecast = await getBalanceWithForecast(WS_A);
    expect(aForecast.consolidado).toBe(0);
    expect(aForecast.previstoFimMes).toBe(0);

    const aProjection = await getProjection(WS_A);
    expect(aProjection.every((pt) => pt.balanceCents === 0)).toBe(true);

    const aCashflow = await getCashflow(WS_A);
    expect(aCashflow.receita).toBe(0);
    expect(aCashflow.despesa).toBe(0);
  });
});
