import { describe, it, expect } from "vitest";
import { callAction } from "@/lib/client/callAction";

describe("callAction", () => {
  it("passa o resultado adiante no sucesso", async () => {
    const res = await callAction(async () => ({ ok: true as const, data: { id: "x" } }));
    expect(res).toEqual({ ok: true, data: { id: "x" } });
  });

  it("converte fetch error (offline) em ActionResult legível", async () => {
    const res = await callAction<never>(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected fail");
    expect(res.error.code).toBe("OFFLINE");
    expect(res.error.message).toBe("Sem conexão. Tente novamente.");
  });
});
