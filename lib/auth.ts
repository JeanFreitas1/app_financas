// lib/auth.ts
import NextAuth from "next-auth";
import type { Adapter } from "next-auth/adapters";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { basePrisma } from "./prisma";
import { withWorkspace } from "./tenant";
import { seedDefaultCategories } from "./seed/defaultCategories";

/** Cria o espaço "Pessoal" + Membership OWNER. Idempotente por user. */
export async function bootstrapPersonalWorkspace(userId: string): Promise<void> {
  const existing = await basePrisma.membership.count({ where: { userId } });
  if (existing > 0) return;
  let ws;
  try {
    ws = await basePrisma.$transaction(async (tx) => {
      const created = await tx.workspace.create({ data: { name: "Pessoal", kind: "PERSONAL" } });
      await tx.membership.create({ data: { workspaceId: created.id, userId, role: "OWNER" } });
      return created;
    });
  } catch (e) {
    // cinto-e-suspensórios contra corrida no 1º login: se outra request já criou, ok.
    const after = await basePrisma.membership.count({ where: { userId } });
    if (after === 0) throw e;
    return; // outra request já criou (e semeará) — não semear aqui
  }
  try {
    await withWorkspace(ws.id, (db) => seedDefaultCategories(db, ws.id));
  } catch (e) {
    // Falha ruidosa: erro claro no fluxo do 1º login em vez de 500 opaco.
    // O count-guard acima NÃO re-seeda em logins seguintes (decisão da Fase 6).
    console.error("[bootstrap] seed de categorias padrão falhou:", e);
    const detail = e instanceof Error ? e.message : String(e);
    throw new Error(`Falha ao criar as categorias padrão do espaço Pessoal: ${detail}`);
  }
}

// Adapter customizado: o @auth/prisma-adapter fala com prisma.account; nosso
// modelo OAuth chama OAuthAccount. Sobrescrevemos TODOS os métodos de conta.
// Na versão 2.11.2 do adapter, os métodos que tocam `account` são:
// getUserByAccount, linkAccount, unlinkAccount e getAccount.
const base = PrismaAdapter(basePrisma);
const adapter: Adapter = {
  ...base,
  getUserByAccount: async (idp) => {
    const acc = await basePrisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: idp },
      select: { user: true },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (acc?.user as any) ?? null;
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  linkAccount: ((data: any) => basePrisma.oAuthAccount.create({ data })) as any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  unlinkAccount: ((idp: any) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    basePrisma.oAuthAccount.delete({ where: { provider_providerAccountId: idp } })) as any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getAccount: (async (providerAccountId: any, provider: any) =>
    basePrisma.oAuthAccount.findFirst({
      where: { providerAccountId, provider },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    })) as any,
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter,
  session: { strategy: "database" },
  providers: [Google],
  events: {
    createUser: async ({ user }) => {
      if (user.id) await bootstrapPersonalWorkspace(user.id);
    },
  },
});
