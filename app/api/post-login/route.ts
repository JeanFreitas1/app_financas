import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { resolveActiveWorkspace } from "@/lib/workspace";
import { ACTIVE_WS_COOKIE } from "@/lib/workspace";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.redirect(new URL("/login", req.url));

  const store = await cookies();
  const ctx = await resolveActiveWorkspace(session.user.id, store.get(ACTIVE_WS_COOKIE)?.value);
  if (!ctx) return NextResponse.redirect(new URL("/onboarding", req.url));

  store.set(ACTIVE_WS_COOKIE, ctx.workspaceId, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: 60 * 60 * 24 * 365,
  });
  return NextResponse.redirect(new URL("/dashboard", req.url));
}
