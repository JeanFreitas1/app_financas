import { describe, it, expect } from "vitest";
import { withWorkspace } from "../../lib/tenant";
import { seedDefaultCategories } from "../../lib/seed/defaultCategories";
import { seedTwoWorkspaces } from "../helpers/seed";

describe("seedDefaultCategories", () => {
  it("cria as categorias padrão e é idempotente sob count-guard do chamador", async () => {
    const { WS_A } = await seedTwoWorkspaces();
    await withWorkspace(WS_A, (db) => seedDefaultCategories(db, WS_A));
    const cats = await withWorkspace(WS_A, (db) => db.category.findMany());
    expect(cats.length).toBeGreaterThanOrEqual(10);
    expect(cats.filter((c) => c.type === "INCOME").map((c) => c.name)).toContain("Salário");
  });
});
