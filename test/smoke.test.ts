import { describe, it, expect } from "vitest";
import { basePrisma } from "../lib/prisma";

describe("harness", () => {
  it("conecta no Postgres de teste e enxerga as tabelas", async () => {
    const rows = await basePrisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*)::bigint AS count FROM information_schema.tables
      WHERE table_schema='public' AND table_name='Workspace'`;
    expect(Number(rows[0].count)).toBe(1);
  });
});
