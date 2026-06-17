import { basePrisma } from "../../lib/prisma";

export const WS_A = "wsaaaaaaaaaaaaaaaaaaaaaaaa";
export const WS_B = "wsbbbbbbbbbbbbbbbbbbbbbbbb";
export const USER_A = "useraaaaaaaaaaaaaaaaaaaaaa";
export const USER_B = "userbbbbbbbbbbbbbbbbbbbbbb";

/** Cria 2 espaços com 1 OWNER cada (cross-workspace, via base client). */
export async function seedTwoWorkspaces() {
  await basePrisma.user.createMany({
    data: [
      { id: USER_A, email: "a@example.com" },
      { id: USER_B, email: "b@example.com" },
    ],
  });
  await basePrisma.workspace.createMany({
    data: [
      { id: WS_A, name: "Espaço A", kind: "PERSONAL" },
      { id: WS_B, name: "Espaço B", kind: "BUSINESS" },
    ],
  });
  await basePrisma.membership.createMany({
    data: [
      { workspaceId: WS_A, userId: USER_A, role: "OWNER" },
      { workspaceId: WS_B, userId: USER_B, role: "OWNER" },
    ],
  });
}
