import { describe, it, expect } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { vi, beforeEach } from "vitest";

let _WS_A = "";
let USER_A = "";
vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: _WS_A, role: "OWNER", userId: USER_A })),
}));

import { createTransaction } from "../../lib/actions/transactions";
import { getConsolidatedBalance } from "../../lib/data/accounts";
import { getBalanceWithForecast } from "../../lib/data/projection";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  _WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("segregação do cartão no consolidado/disponível", () => {
  it("cartão não entra no consolidado; devido reduz o disponível", async () => {
    const { checking, card } = await withWorkspace(WS_A, async (db) => ({
      checking: await db.account.create({ data: { name: "Corrente", type: "CHECKING", openingBalanceCents: 100000 } }),
      card: await db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
    }));
    // compra no cartão que cai na fatura do ciclo atual (hoje)
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 30000, date: today });

    const bal = await getConsolidatedBalance(WS_A);
    expect(bal.consolidado).toBe(100000); // só o corrente
    expect(bal.disponivel).toBe(70000); // − devido do cartão (30000)

    const fc = await getBalanceWithForecast(WS_A);
    expect(fc.consolidado).toBe(100000);
    expect(fc.disponivel).toBe(70000);
  });
});
