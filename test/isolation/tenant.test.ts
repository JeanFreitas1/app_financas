import { describe, it, expect, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { forWorkspace, withWorkspace } from "../../lib/tenant";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";

beforeEach(async () => {
  await seedTwoWorkspaces();
  // 1 conta em cada espaço (criadas com RLS+escopo ativos)
  await withWorkspace(WS_A, (db) => db.account.create({ data: { id: "acc_a", name: "A", type: "CHECKING" } as any }));
  await withWorkspace(WS_B, (db) => db.account.create({ data: { id: "acc_b", name: "B", type: "CHECKING" } as any }));
});

describe("camada (a): escopo de aplicação", () => {
  it("findMany filtra por workspaceId", async () => {
    const rows = await withWorkspace(WS_A, (db) => db.account.findMany());
    expect(rows.map((r) => r.id)).toEqual(["acc_a"]);
  });

  it("findMany preserva filtros do chamador (merge, não sobrescreve)", async () => {
    const rows = await withWorkspace(WS_A, (db) => db.account.findMany({ where: { type: "CHECKING" } }));
    expect(rows).toHaveLength(1);
  });

  it("findUnique by-id de outro tenant retorna null", async () => {
    const found = await withWorkspace(WS_A, (db) => db.account.findUnique({ where: { id: "acc_b" } }));
    expect(found).toBeNull();
  });

  it("create injeta workspaceId mesmo se forjado", async () => {
    const created = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { id: "acc_forge", name: "x", type: "CASH", workspaceId: WS_B } as any }),
    );
    expect(created.workspaceId).toBe(WS_A);
  });

  it("createMany injeta workspaceId em cada item", async () => {
    await withWorkspace(WS_A, (db) =>
      db.account.createMany({ data: [{ name: "c1", type: "CASH" }, { name: "c2", type: "SAVINGS" }] as any }),
    );
    const all = await withWorkspace(WS_A, (db) => db.account.findMany());
    expect(all.every((a) => a.workspaceId === WS_A)).toBe(true);
  });

  it("updateMany/deleteMany só atingem o tenant ativo", async () => {
    const upd = await withWorkspace(WS_A, (db) => db.account.updateMany({ where: {}, data: { archived: true } }));
    expect(upd.count).toBe(1); // só acc_a
    const bStillThere = await withWorkspace(WS_B, (db) => db.account.findMany());
    expect(bStillThere[0].archived).toBe(false);
  });

  it("count conta só o tenant ativo", async () => {
    expect(await withWorkspace(WS_A, (db) => db.account.count())).toBe(1);
  });

  it("modelo cross-workspace (Membership) NÃO é escopado pela extension", async () => {
    const all = await withWorkspace(WS_A, (db) => db.membership.findMany());
    expect(all.length).toBe(2); // vê memberships dos dois espaços (não-tenant)
  });
});
