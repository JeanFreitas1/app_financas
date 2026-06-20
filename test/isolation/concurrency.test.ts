import { describe, it, expect } from "vitest";
import { withWorkspace } from "../../lib/tenant";
import { seedTwoWorkspaces } from "../helpers/seed";

describe("GUC não vaza entre transações intercaladas", () => {
  it("duas withWorkspace concorrentes ficam isoladas", async () => {
    const { WS_A, WS_B } = await seedTwoWorkspaces();

    // Cria uma conta em cada workspace para ter dados a consultar.
    await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta-A", type: "CHECKING" } }),
    );
    await withWorkspace(WS_B, (db) =>
      db.account.create({ data: { name: "Conta-B", type: "SAVINGS" } }),
    );

    // Duas withWorkspace concorrentes: WS_A com delay de 20ms, WS_B sem delay.
    // A GUC é transaction-local — não deve vazar entre as conexões intercaladas.
    const [a, b] = await Promise.all([
      withWorkspace(WS_A, async (db) => {
        await new Promise((r) => setTimeout(r, 20));
        return db.account.findMany();
      }),
      withWorkspace(WS_B, async (db) => db.account.findMany()),
    ]);

    // WS_A só vê suas próprias contas.
    expect(a.every((x: any) => x.workspaceId === WS_A)).toBe(true);
    expect(a.length).toBeGreaterThan(0);

    // WS_B só vê suas próprias contas.
    expect(b.every((x: any) => x.workspaceId === WS_B)).toBe(true);
    expect(b.length).toBeGreaterThan(0);

    // Cross-exclusion explícita: nenhum resultado vaza entre workspaces.
    expect(a.some((x: any) => x.workspaceId === WS_B)).toBe(false);
    expect(b.some((x: any) => x.workspaceId === WS_A)).toBe(false);
  });
});
