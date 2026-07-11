import { describe, it, expect, vi, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { withWorkspace } from "../../lib/tenant";

vi.mock("../../lib/seed/defaultCategories", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../lib/seed/defaultCategories")>();
  return { seedDefaultCategories: vi.fn(mod.seedDefaultCategories) };
});
import { seedDefaultCategories } from "../../lib/seed/defaultCategories";
import { bootstrapPersonalWorkspace } from "../../lib/auth";

describe("bootstrap do 1º login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it("cria workspace Pessoal + Membership OWNER", async () => {
    const u = await basePrisma.user.create({ data: { email: "novo@example.com" } });
    await bootstrapPersonalWorkspace(u.id);
    const ms = await basePrisma.membership.findMany({ where: { userId: u.id }, include: { workspace: true } });
    expect(ms).toHaveLength(1);
    expect(ms[0].role).toBe("OWNER");
    expect(ms[0].workspace.name).toBe("Pessoal");
    expect(ms[0].workspace.kind).toBe("PERSONAL");
  });

  it("é idempotente (não duplica se já tem membership)", async () => {
    const u = await basePrisma.user.create({ data: { email: "novo2@example.com" } });
    await bootstrapPersonalWorkspace(u.id);
    await bootstrapPersonalWorkspace(u.id);
    const count = await basePrisma.membership.count({ where: { userId: u.id } });
    expect(count).toBe(1);
  });

  it("seeda as 10 categorias padrão no caminho feliz", async () => {
    const u = await basePrisma.user.create({ data: { email: "seedok@example.com" } });
    await bootstrapPersonalWorkspace(u.id);
    const m = await basePrisma.membership.findFirst({ where: { userId: u.id } });
    const count = await withWorkspace(m!.workspaceId, (db) => db.category.count());
    expect(count).toBe(10);
  });

  it("falha RUIDOSA com erro claro quando o seed quebra (count-guard permanece)", async () => {
    vi.mocked(seedDefaultCategories).mockRejectedValueOnce(new Error("boom"));
    const u = await basePrisma.user.create({ data: { email: "seedfail@example.com" } });
    await expect(bootstrapPersonalWorkspace(u.id)).rejects.toThrow(/categorias padrão do espaço Pessoal/);
    // count-guard: chamada seguinte não re-seeda nem re-lança (workspace já existe)
    await expect(bootstrapPersonalWorkspace(u.id)).resolves.toBeUndefined();
  });
});
