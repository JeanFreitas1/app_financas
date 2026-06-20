// test/middleware/auth-gate.test.ts
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../../middleware";

function req(path: string, cookie?: string) {
  const r = new NextRequest(new URL(`http://localhost:3000${path}`));
  if (cookie) r.cookies.set("authjs.session-token", cookie);
  return r;
}

describe("middleware cookie-only", () => {
  it("redireciona /dashboard sem cookie → /login", () => {
    const res = middleware(req("/dashboard"));
    expect(res.headers.get("location")).toContain("/login");
  });
  it("deixa passar com cookie de sessão", () => {
    const res = middleware(req("/dashboard", "abc"));
    expect(res.headers.get("location")).toBeNull();
  });
});
