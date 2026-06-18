// lib/actions/members.ts
"use server";
import { revalidatePath } from "next/cache";
import { basePrisma } from "../prisma";
import { requireOwner, requireWorkspace } from "../workspace";
import { inviteCore, revokeInviteCore, removeMemberCore } from "./members.core";

export async function inviteToWorkspace(email: string) {
  const inv = await inviteCore(await requireOwner(), email);
  revalidatePath("/mais/espacos");
  return inv;
}
export async function revokeInvite(inviteId: string) {
  await revokeInviteCore(await requireOwner(), inviteId);
  revalidatePath("/mais/espacos");
}
export async function removeMember(userId: string) {
  await removeMemberCore(await requireOwner(), userId);
  revalidatePath("/mais/espacos");
}
export async function listMembers() {
  const ctx = await requireWorkspace();
  const ms = await basePrisma.membership.findMany({ where: { workspaceId: ctx.workspaceId }, include: { user: true }, orderBy: { createdAt: "asc" } });
  return ms.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email, role: m.role }));
}

/** Convites PENDING do espaço ativo (pra renderizar o link copiável). */
export async function listInvites() {
  const ctx = await requireWorkspace();
  const invites = await basePrisma.invite.findMany({
    where: { workspaceId: ctx.workspaceId, status: "PENDING" }, orderBy: { createdAt: "desc" },
  });
  return invites.map((i) => ({ id: i.id, email: i.email, token: i.token, expiresAt: i.expiresAt }));
}
