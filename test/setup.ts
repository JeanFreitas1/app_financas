import { inject, beforeEach, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";

process.env.DATABASE_URL = inject("databaseUrl");

// 1 client base por worker (o forWorkspace/withWorkspace usam este via lib/tenant).
export const prisma = new PrismaClient();

beforeEach(async () => {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  if (tables) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE;`);
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});
