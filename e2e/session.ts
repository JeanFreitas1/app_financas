// Helper de sessão E2E: cria usuário + espaço + sessão direto no banco (sessão "database"
// do Auth.js) e injeta o cookie no contexto do Playwright. Não toca no código da app.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import type { Browser, BrowserContext } from "@playwright/test";
import { withWorkspace } from "../lib/tenant";
import { seedDefaultCategories } from "../lib/seed/defaultCategories";

export const E2E_EMAIL = "e2e@financas.local";
export const E2E_NOME = "Testador E2E";
const prisma = new PrismaClient();

export async function resetE2EUser(): Promise<{ userId: string; workspaceId: string }> {
  const old = await prisma.user.findUnique({ where: { email: E2E_EMAIL }, include: { memberships: true } });
  if (old) {
    // apaga os espaços do usuário de teste (cascade limpa tudo) e o próprio usuário
    await prisma.workspace.deleteMany({ where: { id: { in: old.memberships.map((m) => m.workspaceId) } } });
    await prisma.user.delete({ where: { id: old.id } });
  }
  const user = await prisma.user.create({ data: { email: E2E_EMAIL, name: E2E_NOME, emailVerified: new Date() } });
  const ws = await prisma.workspace.create({ data: { name: "Pessoal", kind: "PERSONAL" } });
  await prisma.membership.create({ data: { workspaceId: ws.id, userId: user.id, role: "OWNER" } });
  await withWorkspace(ws.id, (db) => seedDefaultCategories(db, ws.id));
  return { userId: user.id, workspaceId: ws.id };
}

export async function createSessionCookie(userId: string) {
  const sessionToken = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: { sessionToken, userId, expires: new Date(Date.now() + 24 * 3600 * 1000) },
  });
  return { name: "authjs.session-token", value: sessionToken, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" as const };
}

export async function loggedInContext(browser: Browser, userId: string, opts?: Parameters<Browser["newContext"]>[0]): Promise<BrowserContext> {
  const ctx = await browser.newContext(opts);
  await ctx.addCookies([await createSessionCookie(userId)]);
  return ctx;
}

export { prisma };
