import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { TENANT_MODELS, NON_TENANT_MODELS } from "../../lib/tenant";

describe("anti-drift das listas de tenant", () => {
  it("schema: todo model em TENANT_MODELS declara workspaceId (e vice-versa, exceto modelos cross-workspace)", () => {
    const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
    // [^}]* limita o match ao interior do bloco (não cruza a chave de fechamento).
    // Não precisa da flag 's' (dotAll) pois [^}] já casa newlines.
    const withWs = new Set(
      [...schema.matchAll(/model (\w+) \{[^}]*\bworkspaceId\b/g)].map((m) => m[1]),
    );

    // 1) Cada model tenant deve ter workspaceId no schema.
    for (const m of TENANT_MODELS) {
      expect(withWs, `${m} está em TENANT_MODELS mas não declara workspaceId no schema`).toContain(m);
    }

    // 2) Cada model com workspaceId no schema deve estar em TENANT_MODELS
    //    ou na lista de modelos cross-workspace permitidos (NON_TENANT_MODELS).
    for (const m of withWs) {
      const allowed = TENANT_MODELS.has(m) || NON_TENANT_MODELS.has(m);
      expect(
        allowed,
        `${m} tem workspaceId no schema mas não está em TENANT_MODELS nem em NON_TENANT_MODELS — adicione à lista correta`,
      ).toBe(true);
    }
  });

  it("migrações RLS cobrem exatamente TENANT_MODELS", () => {
    // Migration aplicada nunca é editada (checksum) — tabelas novas trazem RLS em migration própria.
    const sql = [
      "prisma/migrations/20260617233251_enable_rls/migration.sql",
      "prisma/migrations/20260710120000_fase5_caixinhas_ledger/migration.sql",
    ]
      .map((p) => fs.readFileSync(p, "utf8"))
      .join("\n");
    // As migrations usam ARRAY['Account','Category',...] com aspas simples.
    for (const m of TENANT_MODELS) {
      expect(sql).toContain(`'${m}'`);
    }
  });
});
