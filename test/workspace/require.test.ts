import { describe, it, expect, beforeEach } from "vitest";
import { resolveActiveWorkspace } from "../../lib/workspace";
import { seedTwoWorkspaces, WS_A, WS_B, USER_A } from "../helpers/seed";

beforeEach(seedTwoWorkspaces);

describe("resolveActiveWorkspace", () => {
  it("usa o cookie quando o user é membro", async () => {
    const r = await resolveActiveWorkspace(USER_A, WS_A);
    expect(r).toEqual({ workspaceId: WS_A, role: "OWNER", userId: USER_A });
  });

  it("ignora cookie de espaço onde o user NÃO é membro (fallback)", async () => {
    const r = await resolveActiveWorkspace(USER_A, WS_B); // USER_A não é membro de B
    expect(r?.workspaceId).toBe(WS_A); // fallback p/ membership do user
  });

  it("fallback quando cookie ausente", async () => {
    const r = await resolveActiveWorkspace(USER_A, undefined);
    expect(r?.workspaceId).toBe(WS_A);
  });

  it("retorna null quando user não tem nenhum espaço", async () => {
    const r = await resolveActiveWorkspace("user_sem_espaco", undefined);
    expect(r).toBeNull();
  });
});
