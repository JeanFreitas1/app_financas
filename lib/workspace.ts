// lib/workspace.ts
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { basePrisma } from "./prisma";
import { auth } from "./auth";

export const ACTIVE_WS_COOKIE = "active_workspace";
export type WorkspaceCtx = { workspaceId: string; role: "OWNER" | "MEMBER"; userId: string };

/** Lógica pura e testável: resolve o workspace efetivo (cookie validado ou fallback). */
export async function resolveActiveWorkspace(
  userId: string,
  cookieWsId: string | undefined,
): Promise<WorkspaceCtx | null> {
  if (cookieWsId) {
    const m = await basePrisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId: cookieWsId, userId } },
    });
    if (m) return { workspaceId: cookieWsId, role: m.role, userId };
  }
  const fallback = await basePrisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return fallback ? { workspaceId: fallback.workspaceId, role: fallback.role, userId } : null;
}

/** Gate pra Server Components/layout (runtime Node). Não escreve cookie. */
export async function requireWorkspace(): Promise<WorkspaceCtx> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const cookieWsId = (await cookies()).get(ACTIVE_WS_COOKIE)?.value;
  const ctx = await resolveActiveWorkspace(session!.user!.id, cookieWsId);
  if (!ctx) redirect("/onboarding");
  return ctx;
}

export async function requireOwner(): Promise<WorkspaceCtx> {
  const ctx = await requireWorkspace();
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER pode executar esta ação");
  return ctx;
}
