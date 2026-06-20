import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";

let WS_A = ""; let USER_A = "";
vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant — withWorkspace roda de verdade contra o DB

import { createAccount, archiveAccount, listAccounts } from "../../lib/actions/accounts";

beforeEach(async () => { const s = await seedTwoWorkspaces(); WS_A = s.WS_A; USER_A = s.USER_A; });

describe("actions de contas", () => {
  it("cria, lista com saldo e arquiva (sem deletar)", async () => {
    const c = await createAccount({ name: "Nubank", type: "CHECKING", openingBalanceCents: 1000 });
    expect(c.ok).toBe(true);
    const list = await listAccounts({});
    expect(list.ok && list.data[0]?.balanceCents).toBe(1000);
    if (c.ok) { const a = await archiveAccount({ id: c.data.id }); expect(a.ok && a.data.archived).toBe(true); }
  });
});
