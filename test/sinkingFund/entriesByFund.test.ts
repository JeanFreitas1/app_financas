import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { createSinkingFund, contributeSinkingFund, withdrawSinkingFund } from "../../lib/actions/sinkingFunds";
import { getSinkingFundEntries, getSinkingFundEntriesByFund } from "../../lib/data/sinkingFunds";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("getSinkingFundEntriesByFund", () => {
  it("retorna os mesmos dados que o per-fund, agrupados (fund sem entries fica fora)", async () => {
    const f1 = await createSinkingFund({ name: "IPVA", targetCents: 120000, monthlyContributionCents: 0 });
    if (!f1.ok) throw new Error("Expected ok");
    const f2 = await createSinkingFund({ name: "Seguro", targetCents: 90000, monthlyContributionCents: 0 });
    if (!f2.ok) throw new Error("Expected ok");
    const f3 = await createSinkingFund({ name: "Vazia", targetCents: 10000, monthlyContributionCents: 0 });
    if (!f3.ok) throw new Error("Expected ok");

    await contributeSinkingFund({ id: f1.data.id, amountCents: 5000 });
    await contributeSinkingFund({ id: f1.data.id, amountCents: 3000 });
    await withdrawSinkingFund({ id: f1.data.id, amountCents: 2000 });
    await contributeSinkingFund({ id: f2.data.id, amountCents: 7000 });

    const byFund = await getSinkingFundEntriesByFund(WS_A);

    // igualdade de DADOS com o caminho per-fund (não contagem de round-trips)
    expect(byFund[f1.data.id]).toEqual(await getSinkingFundEntries(WS_A, f1.data.id));
    expect(byFund[f2.data.id]).toEqual(await getSinkingFundEntries(WS_A, f2.data.id));
    expect(byFund[f1.data.id]).toHaveLength(3);
    expect(byFund[f2.data.id]).toHaveLength(1);
    expect(byFund[f3.data.id]).toBeUndefined();
  });
});
