import { describe, it, expect } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { bootstrapPersonalWorkspace } from "../../lib/auth";

describe("bootstrap do 1º login", () => {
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
});
