import { describe, it, expect, beforeEach, vi } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { inviteCore, acceptInviteCore, revokeInviteCore, removeMemberCore } from "../../lib/actions/members.core";
import { seedTwoWorkspaces, WS_A, USER_A, USER_B } from "../helpers/seed";

beforeEach(seedTwoWorkspaces);

const ownerCtx = { workspaceId: WS_A, role: "OWNER" as const, userId: USER_A };

describe("convites e membros", () => {
  it("inviteCore cria convite PENDING com expiração e revoga PENDING anterior do mesmo email", async () => {
    const i1 = await inviteCore(ownerCtx, "c@example.com");
    const i2 = await inviteCore(ownerCtx, "c@example.com");
    const old = await basePrisma.invite.findUnique({ where: { id: i1.id } });
    expect(old?.status).toBe("REVOKED");
    expect(i2.status).toBe("PENDING");
    expect(i2.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("acceptInviteCore exige email correspondente", async () => {
    const inv = await inviteCore(ownerCtx, "c@example.com");
    const wrong = await basePrisma.user.create({ data: { id: "u_wrong", email: "outro@example.com" } });
    await expect(acceptInviteCore(inv.token, wrong.id, "outro@example.com")).rejects.toThrow();
  });

  it("acceptInviteCore cria membership quando email casa; idempotente", async () => {
    const inv = await inviteCore(ownerCtx, "c@example.com");
    const u = await basePrisma.user.create({ data: { id: "u_c", email: "c@example.com" } });
    const m1 = await acceptInviteCore(inv.token, u.id, "c@example.com");
    expect(m1.role).toBe("MEMBER");
    // idempotente: aceitar de novo não duplica
    const m2 = await acceptInviteCore(inv.token, u.id, "c@example.com");
    expect(m2.id).toBe(m1.id);
  });

  it("acceptInviteCore recusa convite expirado", async () => {
    const inv = await inviteCore(ownerCtx, "c@example.com");
    await basePrisma.invite.update({ where: { id: inv.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const u = await basePrisma.user.create({ data: { id: "u_c2", email: "c@example.com" } });
    await expect(acceptInviteCore(inv.token, u.id, "c@example.com")).rejects.toThrow();
  });

  it("removeMemberCore bloqueia remover o último OWNER e a si mesmo", async () => {
    await expect(removeMemberCore(ownerCtx, USER_A)).rejects.toThrow(); // a si mesmo
    await basePrisma.membership.create({ data: { workspaceId: WS_A, userId: USER_B, role: "MEMBER" } });
    await removeMemberCore(ownerCtx, USER_B);
    const m = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: WS_A, userId: USER_B } } });
    expect(m).toBeNull();
  });
});
