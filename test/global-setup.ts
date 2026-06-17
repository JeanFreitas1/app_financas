import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";
import { Client } from "pg";
import type { GlobalSetupContext } from "vitest/node";

let container: StartedPostgreSqlContainer;

export async function setup({ provide }: GlobalSetupContext) {
  container = await new PostgreSqlContainer("postgres:16-alpine").start();

  // 1) cria app_user (não-superuser) e dá posse do schema public a ele
  const admin = new Client({ connectionString: container.getConnectionUri() });
  await admin.connect();
  await admin.query(
    `CREATE ROLE app_user WITH LOGIN PASSWORD 'app_dev_pw' NOSUPERUSER NOBYPASSRLS`,
  );
  await admin.query(`GRANT ALL ON SCHEMA public TO app_user`);
  await admin.query(`ALTER SCHEMA public OWNER TO app_user`);
  await admin.end();

  // 2) URL do app_user (mesmo host/porta/db do container, role app_user)
  const host = container.getHost();
  const port = container.getPort();
  const db = container.getDatabase();
  const appUrl = `postgresql://app_user:app_dev_pw@${host}:${port}/${db}?schema=public`;

  // 3) migrations aplicadas COMO app_user (Windows-safe: env por objeto + shell)
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: appUrl },
    stdio: "inherit",
    shell: process.platform === "win32" ? "cmd.exe" : "/bin/sh",
  });

  provide("databaseUrl", appUrl);
}

export async function teardown() {
  await container?.stop();
}

declare module "vitest" {
  interface ProvidedContext {
    databaseUrl: string;
  }
}
