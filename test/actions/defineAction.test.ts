// test/actions/defineAction.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: "ws_1", role: "OWNER", userId: "u_1" })),
}));
vi.mock("../../lib/tenant", () => ({
  withWorkspace: vi.fn(async (_ws: string, cb: any) => cb({} as any)),
}));

import { z } from "zod";
import { defineAction } from "../../lib/actions/defineAction";

describe("defineAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retorna ok:true com data do handler quando input é válido", async () => {
    const action = defineAction(z.object({ name: z.string().min(1) }), async (_db, ctx, input) => ({
      echoed: input.name, by: ctx.userId,
    }));
    const r = await action({ name: "Conta" });
    expect(r).toEqual({ ok: true, data: { echoed: "Conta", by: "u_1" } });
  });

  it("retorna ok:false com erros por campo quando o zod falha", async () => {
    const action = defineAction(z.object({ name: z.string().min(1) }), async () => ({}));
    const r = await action({ name: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.fields).toHaveProperty("name");
  });

  it("converte throw do handler em ok:false (sem vazar exceção)", async () => {
    const action = defineAction(z.object({}), async () => { throw new Error("Apenas o OWNER..."); });
    const r = await action({});
    expect(r).toEqual({ ok: false, error: { code: "ERROR", message: "Apenas o OWNER..." } });
  });
});
