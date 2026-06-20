// lib/actions/workspaces.core.ts  — SEM "use server"; nunca exposto como action
import { basePrisma } from "../prisma";
import { withWorkspace } from "../tenant";
import { seedDefaultCategories } from "../seed/defaultCategories";
import type { WorkspaceCtx } from "../workspace";

export async function createWorkspaceCore(userId: string, name: string, kind: "PERSONAL" | "BUSINESS" | "OTHER") {
  const ws = await basePrisma.$transaction(async (tx) => {
    const created = await tx.workspace.create({ data: { name, kind } });
    await tx.membership.create({ data: { workspaceId: created.id, userId, role: "OWNER" } });
    return created;
  });
  await withWorkspace(ws.id, (db) => seedDefaultCategories(db, ws.id));
  return ws;
}

export async function renameWorkspaceCore(ctx: WorkspaceCtx, name: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER pode renomear");
  await basePrisma.workspace.update({ where: { id: ctx.workspaceId }, data: { name } });
}

export async function leaveWorkspaceCore(ctx: WorkspaceCtx) {
  const owners = await basePrisma.membership.count({ where: { workspaceId: ctx.workspaceId, role: "OWNER" } });
  if (ctx.role === "OWNER" && owners <= 1) {
    throw new Error("Você é o último OWNER — transfira o ownership antes de sair");
  }
  await basePrisma.membership.delete({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: ctx.userId } } });
}

export async function transferOwnershipCore(ctx: WorkspaceCtx, toUserId: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER pode transferir");
  const target = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: toUserId } } });
  if (!target) throw new Error("Destinatário não é membro do espaço");
  await basePrisma.membership.update({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: toUserId } }, data: { role: "OWNER" } });
}
