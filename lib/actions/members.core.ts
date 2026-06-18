// lib/actions/members.core.ts  — SEM "use server"
import { randomBytes } from "node:crypto";
import { basePrisma } from "../prisma";
import type { WorkspaceCtx } from "../workspace";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function inviteCore(ctx: WorkspaceCtx, email: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER convida");
  const normalized = email.trim().toLowerCase();
  return basePrisma.$transaction(async (tx) => {
    await tx.invite.updateMany({
      where: { workspaceId: ctx.workspaceId, email: normalized, status: "PENDING" },
      data: { status: "REVOKED" },
    });
    return tx.invite.create({
      data: {
        workspaceId: ctx.workspaceId, email: normalized,
        token: randomBytes(24).toString("base64url"),
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    });
  });
}

export async function acceptInviteCore(token: string, userId: string, userEmail: string) {
  const invite = await basePrisma.invite.findUnique({ where: { token } });
  if (!invite) throw new Error("Convite inválido");
  if (invite.email !== userEmail.trim().toLowerCase()) throw new Error("Este convite é para outro e-mail");

  // idempotente: se já é membro, retorna o membership existente
  const existing = await basePrisma.membership.findUnique({
    where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId } },
  });
  if (existing) return existing;

  if (invite.status !== "PENDING") throw new Error("Convite inválido");
  if (invite.expiresAt.getTime() < Date.now()) throw new Error("Convite expirado");

  return basePrisma.$transaction(async (tx) => {
    const m = await tx.membership.create({ data: { workspaceId: invite.workspaceId, userId, role: "MEMBER" } });
    await tx.invite.update({ where: { id: invite.id }, data: { status: "ACCEPTED", acceptedAt: new Date(), acceptedByUserId: userId } });
    return m;
  });
}

export async function revokeInviteCore(ctx: WorkspaceCtx, inviteId: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER revoga");
  await basePrisma.invite.updateMany({ where: { id: inviteId, workspaceId: ctx.workspaceId, status: "PENDING" }, data: { status: "REVOKED" } });
}

export async function removeMemberCore(ctx: WorkspaceCtx, targetUserId: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER remove membros");
  if (targetUserId === ctx.userId) throw new Error("Use 'sair do espaço' para se remover");
  const target = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: targetUserId } } });
  if (!target) throw new Error("Não é membro");
  if (target.role === "OWNER") {
    const owners = await basePrisma.membership.count({ where: { workspaceId: ctx.workspaceId, role: "OWNER" } });
    if (owners <= 1) throw new Error("Não é possível remover o último OWNER");
  }
  await basePrisma.membership.delete({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: targetUserId } } });
}
