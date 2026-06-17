import { describe, it, expect, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import {
  createWorkspaceCore, leaveWorkspaceCore, transferOwnershipCore, renameWorkspaceCore,
} from "../../lib/actions/workspaces.core";
import { seedTwoWorkspaces, WS_A, USER_A, USER_B } from "../helpers/seed";

beforeEach(seedTwoWorkspaces);

describe("espaços", () => {
  it("createWorkspaceCore cria espaço + OWNER", async () => {
    const ws = await createWorkspaceCore(USER_A, "Empresa", "BUSINESS");
    const m = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ws.id, userId: USER_A } } });
    expect(m?.role).toBe("OWNER");
  });

  it("renameWorkspaceCore renomeia", async () => {
    await renameWorkspaceCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A }, "Casa");
    const ws = await basePrisma.workspace.findUnique({ where: { id: WS_A } });
    expect(ws?.name).toBe("Casa");
  });

  it("leaveWorkspaceCore bloqueia o último OWNER", async () => {
    await expect(
      leaveWorkspaceCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A }),
    ).rejects.toThrow(/último OWNER/i);
  });

  it("transferOwnershipCore promove e permite sair", async () => {
    await basePrisma.membership.create({ data: { workspaceId: WS_A, userId: USER_B, role: "MEMBER" } });
    await transferOwnershipCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A }, USER_B);
    const mb = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: WS_A, userId: USER_B } } });
    expect(mb?.role).toBe("OWNER");
    // agora USER_A pode sair (não é mais o último OWNER)
    await leaveWorkspaceCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A });
    const ma = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: WS_A, userId: USER_A } } });
    expect(ma).toBeNull();
  });
});
