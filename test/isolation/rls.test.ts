import { describe, it, expect, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { forWorkspace, withWorkspace } from "../../lib/tenant";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";

beforeEach(async () => {
  await seedTwoWorkspaces();
  await withWorkspace(WS_A, (db) => db.account.create({ data: { id: "acc_a", name: "A", type: "CHECKING" } as any }));
  await withWorkspace(WS_B, (db) => db.account.create({ data: { id: "acc_b", name: "B", type: "CHECKING" } as any }));
});

describe("camada (b): RLS / fail-closed", () => {
  it("base client SEM GUC não enxerga nenhuma linha tenant", async () => {
    const count = await basePrisma.account.count();
    expect(count).toBe(0);
  });

  it("forWorkspace SEM transação/GUC retorna 0 (RLS autoritativa)", async () => {
    const rows = await forWorkspace(WS_A).account.findMany();
    expect(rows).toHaveLength(0);
  });

  it("$queryRaw cru sem GUC retorna 0 linhas", async () => {
    const rows = await basePrisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Account"`;
    expect(rows).toHaveLength(0);
  });

  it("$queryRaw dentro de withWorkspace(WS_A) só vê A", async () => {
    const rows = await withWorkspace(WS_A, (db) => db.$queryRaw<{ id: string }[]>`SELECT id FROM "Account"`);
    expect(rows.map((r) => r.id)).toEqual(["acc_a"]);
  });

  it("INSERT raw forjando outro tenant é barrado por WITH CHECK", async () => {
    await expect(
      withWorkspace(WS_A, (db) =>
        db.$executeRaw`INSERT INTO "Account"(id,name,type,"workspaceId","openingBalanceCents","archived") VALUES ('x','x','CASH',${WS_B},0,false)`,
      ),
    ).rejects.toThrow();
  });

  it("GUC reseta no fim da tx (conexão volta fail-closed)", async () => {
    await withWorkspace(WS_A, (db) => db.account.findMany());
    const after = await basePrisma.account.count(); // sem withWorkspace
    expect(after).toBe(0);
  });
});
