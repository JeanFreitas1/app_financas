// lib/actions/workspaces.ts
"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { basePrisma } from "../prisma";
import { requireWorkspace, requireOwner, resolveActiveWorkspace, ACTIVE_WS_COOKIE } from "../workspace";
import { auth } from "../auth";
import { createWorkspaceCore, renameWorkspaceCore, leaveWorkspaceCore, transferOwnershipCore } from "./workspaces.core";

async function setActiveCookie(workspaceId: string) {
  (await cookies()).set(ACTIVE_WS_COOKIE, workspaceId, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: 60 * 60 * 24 * 365,
  });
}

export async function createWorkspace(name: string, kind: "PERSONAL" | "BUSINESS" | "OTHER") {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const ws = await createWorkspaceCore(session!.user!.id, name, kind);
  await setActiveCookie(ws.id); // novo vira ativo (padrão Slack)
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function switchWorkspace(workspaceId: string) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const ctx = await resolveActiveWorkspace(session!.user!.id, workspaceId);
  if (!ctx || ctx.workspaceId !== workspaceId) throw new Error("Você não é membro deste espaço");
  await setActiveCookie(workspaceId);
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function renameWorkspace(name: string) {
  await renameWorkspaceCore(await requireOwner(), name);
  revalidatePath("/", "layout");
}

export async function leaveWorkspace() {
  await leaveWorkspaceCore(await requireWorkspace());
  revalidatePath("/", "layout");
  redirect("/api/post-login"); // re-resolve o espaço ativo
}

export async function transferOwnership(toUserId: string) {
  await transferOwnershipCore(await requireOwner(), toUserId);
  revalidatePath("/", "layout");
}

export async function listWorkspaces() {
  const session = await auth();
  if (!session?.user?.id) return [];
  const ms = await basePrisma.membership.findMany({
    where: { userId: session.user.id }, include: { workspace: true }, orderBy: { createdAt: "asc" },
  });
  return ms.map((m) => ({ id: m.workspace.id, name: m.workspace.name, kind: m.workspace.kind, role: m.role }));
}
