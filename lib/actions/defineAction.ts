// lib/actions/defineAction.ts
import { ZodError, type ZodType } from "zod";
import { requireWorkspace, type WorkspaceCtx } from "../workspace";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

export type WorkspaceContext = WorkspaceCtx; // { workspaceId, role: "OWNER"|"MEMBER", userId }

export function defineAction<I, O>(
  schema: ZodType<I>,
  handler: (db: ScopedPrismaClient, ctx: WorkspaceContext, input: I) => Promise<O>,
): (raw: unknown) => Promise<ActionResult<O>> {
  return async (raw: unknown): Promise<ActionResult<O>> => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of (parsed.error as ZodError).issues) {
        const key = issue.path.join(".") || "_";
        if (!fields[key]) fields[key] = issue.message;
      }
      return { ok: false, error: { code: "VALIDATION", message: "Dados inválidos", fields } };
    }
    try {
      const ctx = await requireWorkspace();
      const data = await withWorkspace(ctx.workspaceId, (db) => handler(db, ctx, parsed.data));
      return { ok: true, data };
    } catch (e) {
      return { ok: false, error: { code: "ERROR", message: e instanceof Error ? e.message : "Erro" } };
    }
  };
}
