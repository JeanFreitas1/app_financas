# Fase 0 — Base + Espaços: Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colocar de pé a fundação do app de finanças (Next.js 15 + Prisma + Postgres + Auth.js Google) com a fronteira de isolamento multi-tenant — espaços isolados, troca de espaço, convites por e-mail e gestão de membros — blindada em duas camadas (cliente Prisma escopado + RLS do Postgres) e coberta por testes de isolamento.

**Architecture:** App Router (runtime Node) com Server Actions pras mutations. O isolamento tem duas camadas: (a) `tenantExtension` via `$extends` injeta `workspaceId` em `where`/`data` dos 7 modelos tenant; (b) **RLS do Postgres** é a garantia autoritativa, ativada por `withWorkspace(wsId, cb)` — uma interactive transaction cujo 1º statement seta a GUC `app.current_workspace_id` transaction-local. O app conecta como role **não-superuser** `app_user` (superuser ignora RLS). `requireWorkspace()` valida o cookie `active_workspace` contra `Membership` em Server Components (gate de rota); o cookie é escrito só em Route Handlers/Server Actions.

**Tech Stack:** Next.js 15.5.19, React 19.2.7, TypeScript 5.9.3, Prisma 6.19.3 + PostgreSQL 16, Auth.js v5 (`next-auth@5.0.0-beta.31`) + `@auth/prisma-adapter@2.11.2`, Tailwind CSS v4.3.1, Vitest 3.2.6 + `@testcontainers/postgresql@12.0.3`, Docker Compose.

**Spec de origem:** `docs/superpowers/specs/2026-06-17-financas-fase-0-base-espacos-design.md`.

---

## Mapa de arquivos (o que cada um faz)

| Arquivo | Responsabilidade |
|---|---|
| `docker-compose.yml` | Postgres 16 local + volume + healthcheck |
| `docker/init/01-app-user.sql` | Cria role `app_user` (NOSUPERUSER, dono do schema `public`) na 1ª subida do container |
| `.env` / `.env.example` | `DATABASE_URL` (app_user), segredos Auth.js |
| `prisma/schema.prisma` | Schema completo (auth + workspace + financeiro) |
| `prisma/migrations/*_init` | DDL inicial |
| `prisma/migrations/*_enable_rls` | RLS: função GUC + enable/force + policies + grants |
| `lib/prisma.ts` | `basePrisma`: PrismaClient singleton (cross-workspace + auth) |
| `lib/tenant.ts` | `tenantExtension`, `forWorkspace`, `withWorkspace` (camadas a+b) |
| `lib/auth.ts` | `NextAuth({...})` + adapter customizado (OAuthAccount) + bootstrap "Pessoal" |
| `lib/workspace.ts` | `requireWorkspace()`, `requireOwner()` (gate + resolução de cookie) |
| `app/api/auth/[...nextauth]/route.ts` | Handlers do Auth.js |
| `app/api/post-login/route.ts` | Pós-login: resolve membership e seta cookie `active_workspace` |
| `lib/actions/workspaces.ts` | Server Actions: create/list/switch/rename/leave/transferOwnership |
| `lib/actions/members.ts` | Server Actions: invite/accept/revoke/removeMember/listMembers |
| `app/(auth)/login/page.tsx` | Tela de login (Google) |
| `app/(app)/layout.tsx` | Gate `requireWorkspace()` + shell (seletor topo + tab bar skeleton) |
| `app/(app)/dashboard/page.tsx` | Placeholder pós-login |
| `app/(app)/mais/espacos/page.tsx` | CRUD de espaços, membros, convites |
| `app/onboarding/page.tsx` | Estado "sem espaço" |
| `app/invite/[token]/page.tsx` | Landing do convite |
| `test/global-setup.ts` | Sobe container, cria `app_user`, `migrate deploy`, `provide(databaseUrl)` |
| `test/setup.ts` | 1 PrismaClient/worker; TRUNCATE+seed por `beforeEach` |
| `test/helpers/seed.ts` | Seed determinístico (WS_A/WS_B) |
| `test/isolation/*.test.ts` | Suíte de isolamento (camadas a+b) |

---

## Convenção de commits e execução

- TDD: teste falhando → roda e vê falhar → implementação mínima → roda e vê passar → commit.
- Rode os testes com `npm test` (Vitest). O harness sobe um Postgres efêmero (testcontainers); **Docker Desktop precisa estar rodando**.
- Comandos shell assumem **Git Bash** no Windows (o ambiente tem). Onde houver diferença relevante de PowerShell, está anotado.

---

## Task 1: Scaffold Next.js 15 + Tailwind v4 + TypeScript

**Files:**
- Create: projeto via `create-next-app` (raiz `C:\Jean\app_financas`)
- Modify: `package.json`, `tsconfig.json`, `app/globals.css`

- [ ] **Step 1: Gerar o app dentro de um diretório temporário e mover pra raiz**

O diretório já tem arquivos (`docs/`, `.git`, `.gitignore`, spec). O `create-next-app` exige diretório vazio, então gere num temp e mova — **sem** clobberar nosso `.git`/`.gitignore`:

```bash
cd /c/Jean
npx create-next-app@15 _scaffold_tmp \
  --typescript --tailwind --eslint --app \
  --no-src-dir --import-alias "@/*" --use-npm --yes
# remove o que NÃO deve sobrescrever o projeto: git do temp, gitignore (mantemos o nosso),
# e node_modules (reinstalamos com versões pinadas no Step 3)
rm -rf _scaffold_tmp/.git _scaffold_tmp/.gitignore _scaffold_tmp/node_modules
# copia o resto (inclusive ocultos) pra raiz
cp -r _scaffold_tmp/. /c/Jean/app_financas/
rm -rf _scaffold_tmp
cd /c/Jean/app_financas
```

`--yes` evita que o gerador trave num prompt interativo (Turbopack/React Compiler). Nosso `.gitignore` já cobre `/.next`, `/node_modules`, `.env*`, `next-env.d.ts`.

- [ ] **Step 2: Pinar as versões do Next 15 (evitar drift pra 16)**

Edite `package.json` para fixar exatamente (sem `^`):

```jsonc
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "next": "15.5.19",
    "react": "19.2.7",
    "react-dom": "19.2.7"
  },
  "devDependencies": {
    "typescript": "5.9.3",
    "@types/node": "22.19.21",
    "@types/react": "19.2.17",
    "@types/react-dom": "19.2.3",
    "tailwindcss": "4.3.1",
    "@tailwindcss/postcss": "4.3.1",
    "eslint-config-next": "15.5.19"
  }
}
```

- [ ] **Step 3: Reinstalar e verificar que compila (build, não dev — dev não sai)**

```bash
npm install
npm run build
```

Expected: `npm run build` compila sem erro e **sai** (exit 0). Não use `npm run dev` aqui — é um servidor que não retorna e travaria a execução.

- [ ] **Step 4: Confirmar Tailwind v4**

`app/globals.css` deve começar com `@import "tailwindcss";` (não as 3 diretivas `@tailwind` da v3) e existir `postcss.config.mjs` com o plugin `@tailwindcss/postcss`. Se o gerador tiver criado v3, substitua `app/globals.css` por:

```css
@import "tailwindcss";
```

e `postcss.config.mjs` por:

```js
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js 15 + Tailwind v4 + TS"
```

---

## Task 2: Postgres local (Docker) + role app_user + env

**Files:**
- Create: `docker-compose.yml`, `docker/init/01-app-user.sql`, `.env`, `.env.example`

- [ ] **Step 1: docker-compose.yml**

Postgres roda como superuser `postgres`; o init script cria o `app_user` não-superuser que o app usa.

```yaml
services:
  db:
    image: postgres:16
    container_name: financas_pg
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres_dev_pw
      POSTGRES_DB: financas
    ports:
      - "5432:5432"
    volumes:
      - financas_pgdata:/var/lib/postgresql/data
      - ./docker/init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d financas"]
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  financas_pgdata:
```

- [ ] **Step 2: docker/init/01-app-user.sql**

Roda **uma vez** na criação do volume (como superuser). Cria `app_user` não-superuser e o torna dono do schema `public` (assim ele roda migrations E é submetido à RLS via FORCE).

```sql
-- app_user: role do app. NOSUPERUSER + NOBYPASSRLS => submetido à RLS.
-- Dono do schema public => pode rodar migrations (DDL) nas próprias tabelas.
CREATE ROLE app_user WITH LOGIN PASSWORD 'app_dev_pw' NOSUPERUSER NOBYPASSRLS;
GRANT ALL ON DATABASE financas TO app_user;
ALTER SCHEMA public OWNER TO app_user;
GRANT ALL ON SCHEMA public TO app_user;
```

- [ ] **Step 3: .env e .env.example**

`.env` (lido pelo Prisma CLI e pelo Next; **não** commitado):

```bash
DATABASE_URL="postgresql://app_user:app_dev_pw@localhost:5432/financas?schema=public"
AUTH_SECRET="GERAR_COM_npx_auth_secret"
AUTH_TRUST_HOST=true
AUTH_GOOGLE_ID="cole_aqui.apps.googleusercontent.com"
AUTH_GOOGLE_SECRET="GOCSPX-cole_aqui"
```

`.env.example` (commitado; mesmos campos com placeholders óbvios). Copie o `.env` trocando os valores por placeholders.

- [ ] **Step 4: Subir o banco e validar o app_user**

```bash
docker compose up -d
docker compose ps    # aguarde STATUS = healthy
# valida que o app_user existe e NÃO é superuser:
docker exec financas_pg psql -U postgres -d financas -c \
  "SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname='app_user';"
```

Expected: uma linha `app_user | f | f` (não superuser, não bypassrls).

- [ ] **Step 5: Gerar o AUTH_SECRET**

```bash
npx auth secret --raw
```

Copie o valor impresso pra `AUTH_SECRET` no `.env`.

- [ ] **Step 6: Commit**

```bash
git add docker-compose.yml docker/init/01-app-user.sql .env.example
git commit -m "chore: postgres docker + app_user role + env example"
```

> `.env` está no `.gitignore` — confirme que não foi commitado.

---

## Task 3: Prisma + cliente base

**Files:**
- Create: `prisma/schema.prisma` (via init), `lib/prisma.ts`
- Install: `prisma`, `@prisma/client`

- [ ] **Step 1: Instalar Prisma (linha 6, por causa do peer dep do adapter)**

```bash
npm install @prisma/client@6.19.3
npm install -D prisma@6.19.3
npx prisma init --datasource-provider postgresql
```

`prisma init` cria `prisma/schema.prisma` e injeta `DATABASE_URL` no `.env` (já existe — mantenha o seu).

- [ ] **Step 2: lib/prisma.ts (cliente base singleton)**

```typescript
// lib/prisma.ts
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __basePrisma?: PrismaClient };

export const basePrisma =
  globalForPrisma.__basePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__basePrisma = basePrisma;
}
```

- [ ] **Step 3: Commit**

```bash
git add prisma/schema.prisma lib/prisma.ts package.json package-lock.json
git commit -m "chore: prisma init + base client"
```

---

## Task 4: Schema completo + migration inicial

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/*_init`

- [ ] **Step 1: Escrever o schema completo**

Substitua o corpo de `prisma/schema.prisma` (mantendo `generator client` e `datasource db`) pelo schema da spec §4.3. Cole exatamente:

```prisma
generator client {
  provider = "prisma-client-js"
}
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ===== AUTH =====
model User {
  id              String         @id @default(cuid())
  name            String?
  email           String         @unique
  image           String?
  emailVerified   DateTime?
  oauthAccounts   OAuthAccount[]
  sessions        Session[]
  memberships     Membership[]
  createdTx       Transaction[]  @relation("CreatedBy")
  acceptedInvites Invite[]       @relation("AcceptedBy")
  createdAt       DateTime       @default(now())
}

model OAuthAccount {
  id                String  @id @default(cuid())
  userId            String
  type              String
  provider          String
  providerAccountId String
  refresh_token     String?
  access_token      String?
  expires_at        Int?
  token_type        String?
  scope             String?
  id_token          String?
  session_state     String?
  user              User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([provider, providerAccountId])
}

model Session {
  id           String   @id @default(cuid())
  sessionToken String   @unique
  userId       String
  expires      DateTime
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model VerificationToken {
  identifier String
  token      String
  expires    DateTime
  @@unique([identifier, token])
}

// ===== WORKSPACE =====
model Workspace {
  id             String          @id @default(cuid())
  name           String
  kind           WorkspaceKind   @default(PERSONAL)
  memberships    Membership[]
  accounts       Account[]
  categories     Category[]
  transactions   Transaction[]
  recurringRules RecurringRule[]
  sinkingFunds   SinkingFund[]
  invites        Invite[]
  createdAt      DateTime        @default(now())
}
enum WorkspaceKind { PERSONAL BUSINESS OTHER }

model Membership {
  id          String    @id @default(cuid())
  workspaceId String
  userId      String
  role        Role      @default(MEMBER)
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt   DateTime  @default(now())
  @@unique([workspaceId, userId])
  @@index([userId])
}
enum Role { OWNER MEMBER }

model Invite {
  id               String       @id @default(cuid())
  workspaceId      String
  email            String
  token            String       @unique
  status           InviteStatus @default(PENDING)
  expiresAt        DateTime
  acceptedAt       DateTime?
  acceptedByUserId String?
  workspace        Workspace    @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  acceptedBy       User?        @relation("AcceptedBy", fields: [acceptedByUserId], references: [id])
  createdAt        DateTime     @default(now())
  @@index([workspaceId])
  @@index([email])
}
enum InviteStatus { PENDING ACCEPTED REVOKED }

// ===== CONTAS =====
model Account {
  id                  String        @id @default(cuid())
  workspaceId         String
  name                String
  type                AccountType
  openingBalanceCents Int           @default(0)
  archived            Boolean       @default(false)
  creditLimitCents    Int?
  closingDay          Int?
  dueDay              Int?
  workspace           Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  transactions        Transaction[]
  invoices            CardInvoice[]
  @@index([workspaceId])
}
enum AccountType { CHECKING SAVINGS CASH CREDIT_CARD }

// ===== CATEGORIAS =====
model Category {
  id                 String           @id @default(cuid())
  workspaceId        String
  name               String
  type               TxType
  parentId           String?
  parent             Category?        @relation("Sub", fields: [parentId], references: [id])
  children           Category[]       @relation("Sub")
  icon               String?
  color              String?
  monthlyBudgetCents Int?
  archived           Boolean          @default(false)
  workspace          Workspace        @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  transactions       Transaction[]
  budgetOverrides    BudgetOverride[]
  @@index([workspaceId])
}

model BudgetOverride {
  id          String    @id @default(cuid())
  workspaceId String
  categoryId  String
  month       String
  amountCents Int
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  category    Category  @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  @@unique([categoryId, month])
  @@index([workspaceId])
}

// ===== TRANSAÇÕES =====
model Transaction {
  id                 String         @id @default(cuid())
  workspaceId        String
  accountId          String
  categoryId         String?
  type               TxType
  amountCents        Int
  date               DateTime
  description        String?
  status             TxStatus       @default(CLEARED)
  recurringRuleId    String?
  installmentGroupId String?
  installmentSeq     Int?
  installmentTotal   Int?
  cardInvoiceId      String?
  transferGroupId    String?
  createdByUserId    String?
  createdBy          User?          @relation("CreatedBy", fields: [createdByUserId], references: [id])
  account            Account        @relation(fields: [accountId], references: [id], onDelete: Cascade)
  category           Category?      @relation(fields: [categoryId], references: [id])
  cardInvoice        CardInvoice?   @relation(fields: [cardInvoiceId], references: [id])
  recurringRule      RecurringRule? @relation(fields: [recurringRuleId], references: [id])
  workspace          Workspace      @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  createdAt          DateTime       @default(now())
  @@index([workspaceId, date])
  @@index([accountId, status])
}
enum TxType   { EXPENSE INCOME TRANSFER }
enum TxStatus { PENDING CLEARED }

// ===== FATURA =====
model CardInvoice {
  id           String        @id @default(cuid())
  workspaceId  String
  accountId    String
  month        String
  closingDate  DateTime
  dueDate      DateTime
  status       InvoiceStatus @default(OPEN)
  workspace    Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  account      Account       @relation(fields: [accountId], references: [id], onDelete: Cascade)
  transactions Transaction[]
  @@unique([accountId, month])
  @@index([workspaceId])
}
enum InvoiceStatus { OPEN CLOSED PAID }

// ===== RECORRÊNCIA =====
model RecurringRule {
  id           String        @id @default(cuid())
  workspaceId  String
  accountId    String
  categoryId   String?
  type         TxType
  name         String
  amountCents  Int
  isEstimate   Boolean       @default(false)
  frequency    Frequency
  dayOfMonth   Int?
  startDate    DateTime
  endDate      DateTime?
  autoPost     Boolean       @default(true)
  workspace    Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  transactions Transaction[]
  @@index([workspaceId])
}
enum Frequency { WEEKLY MONTHLY YEARLY }

// ===== CAIXINHAS =====
model SinkingFund {
  id                       String    @id @default(cuid())
  workspaceId              String
  name                     String
  targetCents              Int
  currentCents             Int       @default(0)
  monthlyContributionCents Int
  dueDate                  DateTime?
  workspace                Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  @@index([workspaceId])
}
```

- [ ] **Step 2: Criar a migration inicial (Docker rodando)**

```bash
docker compose ps                 # garanta healthy
npx prisma migrate dev --name init
```

Expected: cria `prisma/migrations/<timestamp>_init/migration.sql`, aplica no banco, gera o client. Sem erro de conexão.

- [ ] **Step 3: Validar que as tabelas existem e são do app_user**

```bash
docker exec financas_pg psql -U app_user -d financas -c "\dt"
```

Expected: lista `Account`, `Category`, `Transaction`, `Workspace`, `Membership`, `Invite`, `User`, `Session`, etc.

- [ ] **Step 4: Commit**

```bash
git add prisma/
git commit -m "feat: schema completo + migration inicial"
```

---

## Task 5: Harness de teste (Vitest + testcontainers)

**Files:**
- Create: `vitest.config.ts`, `test/global-setup.ts`, `test/setup.ts`, `test/helpers/seed.ts`, `test/smoke.test.ts`
- Install: `vitest`, `@testcontainers/postgresql`

O harness sobe um Postgres efêmero, cria o `app_user` não-superuser, aplica as migrations como `app_user` e expõe a `DATABASE_URL` apontando pro `app_user` (pra RLS valer nos testes).

- [ ] **Step 1: Instalar**

```bash
npm install -D vitest@3.2.6 @testcontainers/postgresql@12.0.3
```

- [ ] **Step 2: vitest.config.ts**

```typescript
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    setupFiles: ["./test/setup.ts"],
    hookTimeout: 120_000,   // startup do container no Windows
    fileParallelism: false, // 1 DB compartilhado -> sem corrida de TRUNCATE
  },
});
```

- [ ] **Step 3: test/global-setup.ts**

Sobe o container (superuser), cria `app_user` + chown do schema, aplica migrations como `app_user`, e provê a URL do `app_user`.

```typescript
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
```

Instale o cliente `pg` (usado só no setup):

```bash
npm install -D pg @types/pg
```

- [ ] **Step 4: test/setup.ts**

```typescript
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
```

> Nota: `lib/tenant.ts` lê `DATABASE_URL` do ambiente; como `setup.ts` seta `process.env.DATABASE_URL` antes de qualquer import de teste, o `basePrisma` conecta no container. Garanta que os testes importam `basePrisma`/`withWorkspace` **depois** desse setup (o Vitest roda `setupFiles` antes dos testes).

- [ ] **Step 5: test/smoke.test.ts (valida o harness)**

```typescript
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
```

- [ ] **Step 6: Rodar e ver passar**

```bash
npm test
```

Expected: PASS. (1ª execução baixa a imagem `postgres:16-alpine` — pode demorar.)

- [ ] **Step 7: test/helpers/seed.ts (seed determinístico)**

```typescript
import { basePrisma } from "../../lib/prisma";

export const WS_A = "wsaaaaaaaaaaaaaaaaaaaaaaaa";
export const WS_B = "wsbbbbbbbbbbbbbbbbbbbbbbbb";
export const USER_A = "useraaaaaaaaaaaaaaaaaaaaaa";
export const USER_B = "userbbbbbbbbbbbbbbbbbbbbbb";

/** Cria 2 espaços com 1 OWNER cada (cross-workspace, via base client). */
export async function seedTwoWorkspaces() {
  await basePrisma.user.createMany({
    data: [
      { id: USER_A, email: "a@example.com" },
      { id: USER_B, email: "b@example.com" },
    ],
  });
  await basePrisma.workspace.createMany({
    data: [
      { id: WS_A, name: "Espaço A", kind: "PERSONAL" },
      { id: WS_B, name: "Espaço B", kind: "BUSINESS" },
    ],
  });
  await basePrisma.membership.createMany({
    data: [
      { workspaceId: WS_A, userId: USER_A, role: "OWNER" },
      { workspaceId: WS_B, userId: USER_B, role: "OWNER" },
    ],
  });
}
```

- [ ] **Step 8: Commit**

```bash
git add vitest.config.ts test/ package.json package-lock.json
git commit -m "test: harness vitest + testcontainers (app_user role)"
```

---

## Task 6: RLS (migration)

**Files:**
- Create: `prisma/migrations/*_enable_rls/migration.sql`

- [ ] **Step 1: Criar a migration vazia e preencher**

```bash
npx prisma migrate dev --create-only --name enable_rls
```

Abra o `migration.sql` criado e cole:

```sql
-- Lê a GUC; NULL quando nunca setada (fail-closed).
CREATE OR REPLACE FUNCTION app_current_workspace_id()
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_workspace_id', true), '')
$$;

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'Account','Category','Transaction','RecurringRule',
    'SinkingFund','CardInvoice','BudgetOverride'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
        FOR ALL
        USING ("workspaceId" = app_current_workspace_id())
        WITH CHECK ("workspaceId" = app_current_workspace_id())
    $f$, tbl);
  END LOOP;
END $$;
```

> `FORCE ROW LEVEL SECURITY` faz o **dono** da tabela (o `app_user`) também obedecer às policies. Como `app_user` é não-superuser, a RLS realmente se aplica. Com a GUC ausente, `app_current_workspace_id()` retorna NULL e `"workspaceId" = NULL` nunca é TRUE → nenhuma linha passa (fail-closed).

- [ ] **Step 2: Aplicar**

```bash
npx prisma migrate dev
```

Expected: aplica `enable_rls`. Sem erro.

- [ ] **Step 3: Commit**

```bash
git add prisma/migrations/
git commit -m "feat: RLS nas tabelas tenant (enable+force+policies)"
```

---

## Task 7: lib/tenant.ts — cliente escopado + withWorkspace

**Files:**
- Create: `lib/tenant.ts`, `test/isolation/tenant.test.ts`

Implementação guiada pelos comportamentos verificados. `withWorkspace` é a realização concreta do §5.3 do spec (interactive transaction + `set_config` + `$extends` no tx client).

- [ ] **Step 1: Testes da camada de aplicação (extension) — escrever falhando**

`test/isolation/tenant.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { forWorkspace, withWorkspace } from "../../lib/tenant";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";

beforeEach(async () => {
  await seedTwoWorkspaces();
  // 1 conta em cada espaço (criadas com RLS+escopo ativos)
  await withWorkspace(WS_A, (db) => db.account.create({ data: { id: "acc_a", name: "A", type: "CHECKING" } }));
  await withWorkspace(WS_B, (db) => db.account.create({ data: { id: "acc_b", name: "B", type: "CHECKING" } }));
});

describe("camada (a): escopo de aplicação", () => {
  it("findMany filtra por workspaceId", async () => {
    const rows = await withWorkspace(WS_A, (db) => db.account.findMany());
    expect(rows.map((r) => r.id)).toEqual(["acc_a"]);
  });

  it("findMany preserva filtros do chamador (merge, não sobrescreve)", async () => {
    const rows = await withWorkspace(WS_A, (db) => db.account.findMany({ where: { type: "CHECKING" } }));
    expect(rows).toHaveLength(1);
  });

  it("findUnique by-id de outro tenant retorna null", async () => {
    const found = await withWorkspace(WS_A, (db) => db.account.findUnique({ where: { id: "acc_b" } }));
    expect(found).toBeNull();
  });

  it("create injeta workspaceId mesmo se forjado", async () => {
    const created = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { id: "acc_forge", name: "x", type: "CASH", workspaceId: WS_B } as any }),
    );
    expect(created.workspaceId).toBe(WS_A);
  });

  it("createMany injeta workspaceId em cada item", async () => {
    await withWorkspace(WS_A, (db) =>
      db.account.createMany({ data: [{ name: "c1", type: "CASH" }, { name: "c2", type: "SAVINGS" }] as any }),
    );
    const all = await withWorkspace(WS_A, (db) => db.account.findMany());
    expect(all.every((a) => a.workspaceId === WS_A)).toBe(true);
  });

  it("updateMany/deleteMany só atingem o tenant ativo", async () => {
    const upd = await withWorkspace(WS_A, (db) => db.account.updateMany({ where: {}, data: { archived: true } }));
    expect(upd.count).toBe(1); // só acc_a
    const bStillThere = await withWorkspace(WS_B, (db) => db.account.findMany());
    expect(bStillThere[0].archived).toBe(false);
  });

  it("count conta só o tenant ativo", async () => {
    expect(await withWorkspace(WS_A, (db) => db.account.count())).toBe(1);
  });

  it("modelo cross-workspace (Membership) NÃO é escopado pela extension", async () => {
    const all = await withWorkspace(WS_A, (db) => db.membership.findMany());
    expect(all.length).toBe(2); // vê memberships dos dois espaços (não-tenant)
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
npm test -- test/isolation/tenant.test.ts
```

Expected: FAIL (`forWorkspace`/`withWorkspace` não existem).

- [ ] **Step 3: Implementar lib/tenant.ts**

```typescript
// lib/tenant.ts
import { Prisma } from "@prisma/client";
import { basePrisma } from "./prisma";

const TENANT_MODELS = new Set<string>([
  "Account", "Category", "Transaction", "RecurringRule",
  "SinkingFund", "CardInvoice", "BudgetOverride",
]);

/** Extension reutilizável: injeta workspaceId nos modelos tenant. */
export function tenantExtension(workspaceId: string) {
  return Prisma.defineExtension({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !TENANT_MODELS.has(model)) return query(args);
          const a = (args ?? {}) as Record<string, any>;

          switch (operation) {
            case "findMany":
            case "findFirst":
            case "findFirstOrThrow":
            case "count":
            case "aggregate":
            case "groupBy":
            case "updateMany":
            case "deleteMany":
              a.where = { ...(a.where ?? {}), workspaceId };
              return query(a as typeof args);

            case "create":
              a.data = { ...(a.data ?? {}), workspaceId };
              return query(a as typeof args);

            case "createMany":
            case "createManyAndReturn": {
              const data = a.data;
              a.data = Array.isArray(data)
                ? data.map((d: Record<string, any>) => ({ ...d, workspaceId }))
                : { ...(data ?? {}), workspaceId };
              return query(a as typeof args);
            }

            case "upsert":
              // where é unique → a RLS garante o tenant; injetamos workspaceId no create.
              a.create = { ...(a.create ?? {}), workspaceId };
              return query(a as typeof args);

            default:
              // findUnique/findUniqueOrThrow/update/delete: o where é unique (não comporta
              // workspaceId composto sem @@unique). Dentro de withWorkspace a RLS escopa por
              // tenant: cross-tenant vira null (find) ou P2025/0 linhas (update/delete). Pass-through.
              return query(args);
          }
        },
      },
    },
  });
}

export type ScopedPrismaClient = ReturnType<typeof makeScopedClient>;
function makeScopedClient(workspaceId: string) {
  return basePrisma.$extends(tenantExtension(workspaceId));
}

/** Camada (a) só (NÃO ativa GUC/RLS). Contra um DB com RLS e sem GUC, retorna 0 linhas. */
export function forWorkspace(workspaceId: string): ScopedPrismaClient {
  if (!workspaceId) throw new Error("forWorkspace: workspaceId vazio");
  return makeScopedClient(workspaceId);
}

/**
 * Padrão recomendado. Estende o client base com a tenantExtension e abre a
 * interactive transaction NO client estendido — assim as operações dentro da
 * transação carregam a extension (injeção de workspaceId) E rodam na mesma
 * conexão da GUC. O 1º statement seta a GUC transaction-local (ativa a RLS).
 * `tx.$executeRaw` não passa pela extension (só ops de modelo passam).
 */
export async function withWorkspace<T>(
  workspaceId: string,
  cb: (db: ScopedPrismaClient) => Promise<T>,
  opts?: { timeout?: number; maxWait?: number },
): Promise<T> {
  if (!workspaceId) throw new Error("withWorkspace: workspaceId vazio");
  const xprisma = makeScopedClient(workspaceId);
  return xprisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`;
      return cb(tx as unknown as ScopedPrismaClient);
    },
    { maxWait: opts?.maxWait ?? 5_000, timeout: opts?.timeout ?? 15_000 },
  );
}
```

> **Ponto de spike (validar antes de seguir):** este desenho assume que a query extension se aplica às operações dentro de `xprisma.$transaction(...)`. Os testes do Step 1/6 são exatamente essa validação — em especial "create injeta workspaceId" e o `beforeEach` que cria contas sem passar `workspaceId`. Se a extension **não** se aplicar dentro da transação, esses creates falham (NOT NULL / RLS WITH CHECK). **Fallback** nesse caso: passar `workspaceId` explicitamente nos `data` dos creates dentro de `withWorkspace` (a RLS continua sendo a garantia). Reporte o resultado do spike antes de prosseguir pras tasks seguintes.

- [ ] **Step 4: Rodar e ver passar**

```bash
npm test -- test/isolation/tenant.test.ts
```

Expected: PASS (todos os casos da camada a).

- [ ] **Step 5: Commit**

```bash
git add lib/tenant.ts test/isolation/tenant.test.ts
git commit -m "feat: cliente Prisma escopado (tenantExtension + withWorkspace)"
```

- [ ] **Step 6: Testes da camada (b) RLS / fail-closed — escrever falhando**

Crie `test/isolation/rls.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { forWorkspace, withWorkspace } from "../../lib/tenant";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";

beforeEach(async () => {
  await seedTwoWorkspaces();
  await withWorkspace(WS_A, (db) => db.account.create({ data: { id: "acc_a", name: "A", type: "CHECKING" } }));
  await withWorkspace(WS_B, (db) => db.account.create({ data: { id: "acc_b", name: "B", type: "CHECKING" } }));
});

describe("camada (b): RLS / fail-closed", () => {
  it("base client SEM GUC não enxerga nenhuma linha tenant", async () => {
    const count = await basePrisma.account.count();
    expect(count).toBe(0);
  });

  it("forWorkspace SEM transação/GUC retorna 0 (RLS autoritativa)", async () => {
    const rows = await forWorkspace(WS_A).account.findMany();
    expect(rows).toHaveLength(0);
  });

  it("$queryRaw cru sem GUC retorna 0 linhas", async () => {
    const rows = await basePrisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Account"`;
    expect(rows).toHaveLength(0);
  });

  it("$queryRaw dentro de withWorkspace(WS_A) só vê A", async () => {
    const rows = await withWorkspace(WS_A, (db) => db.$queryRaw<{ id: string }[]>`SELECT id FROM "Account"`);
    expect(rows.map((r) => r.id)).toEqual(["acc_a"]);
  });

  it("INSERT raw forjando outro tenant é barrado por WITH CHECK", async () => {
    await expect(
      withWorkspace(WS_A, (db) =>
        db.$executeRaw`INSERT INTO "Account"(id,name,type,"workspaceId","openingBalanceCents","archived") VALUES ('x','x','CASH',${WS_B},0,false)`,
      ),
    ).rejects.toThrow();
  });

  it("GUC reseta no fim da tx (conexão volta fail-closed)", async () => {
    await withWorkspace(WS_A, (db) => db.account.findMany());
    const after = await basePrisma.account.count(); // sem withWorkspace
    expect(after).toBe(0);
  });
});
```

- [ ] **Step 7: Rodar e ver passar**

```bash
npm test -- test/isolation/rls.test.ts
```

Expected: PASS. **Se algum teste fail-closed retornar linhas em vez de 0**, o role do banco tem `BYPASSRLS`/é superuser — revise o `app_user` (Task 5 Step 3 / Task 2 Step 4).

- [ ] **Step 8: Commit**

```bash
git add test/isolation/rls.test.ts
git commit -m "test: RLS fail-closed + raw scoping"
```

---

## Task 8: Auth.js v5 + adapter customizado + bootstrap

**Files:**
- Create: `lib/auth.ts`, `app/api/auth/[...nextauth]/route.ts`
- Install: `next-auth`, `@auth/prisma-adapter`

- [ ] **Step 1: Instalar**

```bash
npm install next-auth@5.0.0-beta.31 @auth/prisma-adapter@2.11.2
```

- [ ] **Step 2: Teste do bootstrap (createUser cria "Pessoal" + OWNER) — falhando**

`test/auth/bootstrap.test.ts`:

```typescript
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
```

- [ ] **Step 3: Rodar e ver falhar**

```bash
npm test -- test/auth/bootstrap.test.ts
```

Expected: FAIL (`bootstrapPersonalWorkspace` não existe).

- [ ] **Step 4: Implementar lib/auth.ts**

```typescript
// lib/auth.ts
import NextAuth from "next-auth";
import type { Adapter } from "next-auth/adapters";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { basePrisma } from "./prisma";

/** Cria o espaço "Pessoal" + Membership OWNER. Idempotente por user. */
export async function bootstrapPersonalWorkspace(userId: string): Promise<void> {
  const existing = await basePrisma.membership.count({ where: { userId } });
  if (existing > 0) return;
  try {
    await basePrisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({ data: { name: "Pessoal", kind: "PERSONAL" } });
      await tx.membership.create({ data: { workspaceId: ws.id, userId, role: "OWNER" } });
    });
  } catch (e) {
    // cinto-e-suspensórios contra corrida no 1º login: se outra request já criou, ok.
    const after = await basePrisma.membership.count({ where: { userId } });
    if (after === 0) throw e;
  }
}

// Adapter customizado: o @auth/prisma-adapter fala com prisma.account; nosso
// modelo OAuth chama OAuthAccount. Sobrescrevemos os métodos de conta.
const base = PrismaAdapter(basePrisma);
const adapter: Adapter = {
  ...base,
  getUserByAccount: async (idp) => {
    const acc = await basePrisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: idp },
      select: { user: true },
    });
    return (acc?.user as any) ?? null;
  },
  linkAccount: ((data: any) => basePrisma.oAuthAccount.create({ data })) as any,
  unlinkAccount: ((idp: any) =>
    basePrisma.oAuthAccount.delete({ where: { provider_providerAccountId: idp } })) as any,
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter,
  session: { strategy: "database" },
  providers: [Google],
  events: {
    createUser: async ({ user }) => {
      if (user.id) await bootstrapPersonalWorkspace(user.id);
    },
  },
});
```

- [ ] **Step 5: Rodar e ver passar**

```bash
npm test -- test/auth/bootstrap.test.ts
```

Expected: PASS.

- [ ] **Step 6: Route handler do Auth.js**

`app/api/auth/[...nextauth]/route.ts`:

```typescript
import { handlers } from "@/lib/auth";
export const { GET, POST } = handlers;
```

- [ ] **Step 7: Commit**

```bash
git add lib/auth.ts app/api/auth test/auth/bootstrap.test.ts package.json package-lock.json
git commit -m "feat: auth.js v5 + adapter OAuthAccount + bootstrap Pessoal"
```

---

## Task 9: requireWorkspace + post-login route

**Files:**
- Create: `lib/workspace.ts`, `app/api/post-login/route.ts`
- Create: `test/workspace/require.test.ts`

`requireWorkspace()` deriva o workspace efetivo (cookie validado contra Membership, ou fallback) e NUNCA escreve cookie (roda em Server Component). Pra testar sem o runtime do Next, extraímos a lógica pura em `resolveActiveWorkspace(userId, cookieWsId)`.

- [ ] **Step 1: Teste da resolução — falhando**

`test/workspace/require.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { resolveActiveWorkspace } from "../../lib/workspace";
import { seedTwoWorkspaces, WS_A, WS_B, USER_A } from "../helpers/seed";

beforeEach(seedTwoWorkspaces);

describe("resolveActiveWorkspace", () => {
  it("usa o cookie quando o user é membro", async () => {
    const r = await resolveActiveWorkspace(USER_A, WS_A);
    expect(r).toEqual({ workspaceId: WS_A, role: "OWNER", userId: USER_A });
  });

  it("ignora cookie de espaço onde o user NÃO é membro (fallback)", async () => {
    const r = await resolveActiveWorkspace(USER_A, WS_B); // USER_A não é membro de B
    expect(r?.workspaceId).toBe(WS_A); // fallback p/ membership do user
  });

  it("fallback quando cookie ausente", async () => {
    const r = await resolveActiveWorkspace(USER_A, undefined);
    expect(r?.workspaceId).toBe(WS_A);
  });

  it("retorna null quando user não tem nenhum espaço", async () => {
    const r = await resolveActiveWorkspace("user_sem_espaco", undefined);
    expect(r).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
npm test -- test/workspace/require.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implementar lib/workspace.ts**

```typescript
// lib/workspace.ts
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { basePrisma } from "./prisma";
import { auth } from "./auth";

export const ACTIVE_WS_COOKIE = "active_workspace";
export type WorkspaceCtx = { workspaceId: string; role: "OWNER" | "MEMBER"; userId: string };

/** Lógica pura e testável: resolve o workspace efetivo (cookie validado ou fallback). */
export async function resolveActiveWorkspace(
  userId: string,
  cookieWsId: string | undefined,
): Promise<WorkspaceCtx | null> {
  if (cookieWsId) {
    const m = await basePrisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId: cookieWsId, userId } },
    });
    if (m) return { workspaceId: cookieWsId, role: m.role, userId };
  }
  const fallback = await basePrisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return fallback ? { workspaceId: fallback.workspaceId, role: fallback.role, userId } : null;
}

/** Gate pra Server Components/layout (runtime Node). Não escreve cookie. */
export async function requireWorkspace(): Promise<WorkspaceCtx> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const cookieWsId = (await cookies()).get(ACTIVE_WS_COOKIE)?.value;
  const ctx = await resolveActiveWorkspace(session!.user!.id, cookieWsId);
  if (!ctx) redirect("/onboarding");
  return ctx;
}

export async function requireOwner(): Promise<WorkspaceCtx> {
  const ctx = await requireWorkspace();
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER pode executar esta ação");
  return ctx;
}
```

- [ ] **Step 4: Rodar e ver passar**

```bash
npm test -- test/workspace/require.test.ts
```

Expected: PASS.

- [ ] **Step 5: Route handler pós-login (seta o cookie)**

`app/api/post-login/route.ts`:

```typescript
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
```

- [ ] **Step 6: Commit**

```bash
git add lib/workspace.ts app/api/post-login test/workspace/
git commit -m "feat: requireWorkspace + post-login cookie route"
```

---

## Task 10: Server Actions — espaços

**Files:**
- Create: `lib/actions/workspaces.core.ts` (módulo puro, **sem** `"use server"`), `lib/actions/workspaces.ts` (`"use server"`), `test/actions/workspaces.test.ts`

As actions usam `requireWorkspace`/`requireOwner` (que dependem de `auth()`/`cookies()`). Pra testar a lógica de negócio sem o runtime do Next, cada action delega num "core" puro que recebe `ctx`/`userId` explícito. Testamos os cores.

> ⚠️ **Segurança:** os cores **não** podem morar no arquivo `"use server"` — todo export de um módulo `"use server"` vira um Server Action invocável pelo cliente, e `createWorkspaceCore(userId, …)` aceitaria `userId` arbitrário. Por isso os cores ficam num módulo puro e o arquivo `"use server"` só expõe as actions que chamam `requireWorkspace`/`requireOwner`.

- [ ] **Step 1: Testes dos cores — falhando**

`test/actions/workspaces.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { basePrisma } from "../../lib/prisma";
import {
  createWorkspaceCore, leaveWorkspaceCore, transferOwnershipCore, renameWorkspaceCore,
} from "../../lib/actions/workspaces.core";
import { seedTwoWorkspaces, WS_A, USER_A, USER_B } from "../helpers/seed";

beforeEach(seedTwoWorkspaces);

describe("espaços", () => {
  it("createWorkspaceCore cria espaço + OWNER", async () => {
    const ws = await createWorkspaceCore(USER_A, "Empresa", "BUSINESS");
    const m = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ws.id, userId: USER_A } } });
    expect(m?.role).toBe("OWNER");
  });

  it("renameWorkspaceCore renomeia", async () => {
    await renameWorkspaceCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A }, "Casa");
    const ws = await basePrisma.workspace.findUnique({ where: { id: WS_A } });
    expect(ws?.name).toBe("Casa");
  });

  it("leaveWorkspaceCore bloqueia o último OWNER", async () => {
    await expect(
      leaveWorkspaceCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A }),
    ).rejects.toThrow(/último OWNER/i);
  });

  it("transferOwnershipCore promove e permite sair", async () => {
    await basePrisma.membership.create({ data: { workspaceId: WS_A, userId: USER_B, role: "MEMBER" } });
    await transferOwnershipCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A }, USER_B);
    const mb = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: WS_A, userId: USER_B } } });
    expect(mb?.role).toBe("OWNER");
    // agora USER_A pode sair (não é mais o último OWNER)
    await leaveWorkspaceCore({ workspaceId: WS_A, role: "OWNER", userId: USER_A });
    const ma = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: WS_A, userId: USER_A } } });
    expect(ma).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
npm test -- test/actions/workspaces.test.ts
```

Expected: FAIL.

- [ ] **Step 3a: Implementar os cores em lib/actions/workspaces.core.ts (módulo puro)**

```typescript
// lib/actions/workspaces.core.ts  — SEM "use server"; nunca exposto como action
import { basePrisma } from "../prisma";
import type { WorkspaceCtx } from "../workspace";

export async function createWorkspaceCore(userId: string, name: string, kind: "PERSONAL" | "BUSINESS" | "OTHER") {
  return basePrisma.$transaction(async (tx) => {
    const ws = await tx.workspace.create({ data: { name, kind } });
    await tx.membership.create({ data: { workspaceId: ws.id, userId, role: "OWNER" } });
    return ws;
  });
}

export async function renameWorkspaceCore(ctx: WorkspaceCtx, name: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER pode renomear");
  await basePrisma.workspace.update({ where: { id: ctx.workspaceId }, data: { name } });
}

export async function leaveWorkspaceCore(ctx: WorkspaceCtx) {
  const owners = await basePrisma.membership.count({ where: { workspaceId: ctx.workspaceId, role: "OWNER" } });
  if (ctx.role === "OWNER" && owners <= 1) {
    throw new Error("Você é o último OWNER — transfira o ownership antes de sair");
  }
  await basePrisma.membership.delete({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: ctx.userId } } });
}

export async function transferOwnershipCore(ctx: WorkspaceCtx, toUserId: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER pode transferir");
  const target = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: toUserId } } });
  if (!target) throw new Error("Destinatário não é membro do espaço");
  await basePrisma.membership.update({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: toUserId } }, data: { role: "OWNER" } });
}
```

- [ ] **Step 3b: Implementar as actions em lib/actions/workspaces.ts (`"use server"`)**

```typescript
// lib/actions/workspaces.ts
"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { basePrisma } from "../prisma";
import { requireWorkspace, requireOwner, resolveActiveWorkspace, ACTIVE_WS_COOKIE } from "../workspace";
import { auth } from "../auth";
import { createWorkspaceCore, renameWorkspaceCore, leaveWorkspaceCore, transferOwnershipCore } from "./workspaces.core";

async function setActiveCookie(workspaceId: string) {
  (await cookies()).set(ACTIVE_WS_COOKIE, workspaceId, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: 60 * 60 * 24 * 365,
  });
}

export async function createWorkspace(name: string, kind: "PERSONAL" | "BUSINESS" | "OTHER") {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const ws = await createWorkspaceCore(session!.user!.id, name, kind);
  await setActiveCookie(ws.id); // novo vira ativo (padrão Slack)
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function switchWorkspace(workspaceId: string) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const ctx = await resolveActiveWorkspace(session!.user!.id, workspaceId);
  if (!ctx || ctx.workspaceId !== workspaceId) throw new Error("Você não é membro deste espaço");
  await setActiveCookie(workspaceId);
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function renameWorkspace(name: string) {
  await renameWorkspaceCore(await requireOwner(), name);
  revalidatePath("/", "layout");
}

export async function leaveWorkspace() {
  await leaveWorkspaceCore(await requireWorkspace());
  revalidatePath("/", "layout");
  redirect("/api/post-login"); // re-resolve o espaço ativo
}

export async function transferOwnership(toUserId: string) {
  await transferOwnershipCore(await requireOwner(), toUserId);
  revalidatePath("/", "layout");
}

export async function listWorkspaces() {
  const session = await auth();
  if (!session?.user?.id) return [];
  const ms = await basePrisma.membership.findMany({
    where: { userId: session.user.id }, include: { workspace: true }, orderBy: { createdAt: "asc" },
  });
  return ms.map((m) => ({ id: m.workspace.id, name: m.workspace.name, kind: m.workspace.kind, role: m.role }));
}
```

- [ ] **Step 4: Rodar e ver passar**

```bash
npm test -- test/actions/workspaces.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/actions/workspaces.core.ts lib/actions/workspaces.ts test/actions/workspaces.test.ts
git commit -m "feat: server actions de espaços (create/switch/rename/leave/transfer)"
```

---

## Task 11: Server Actions — membros e convites

**Files:**
- Create: `lib/actions/members.core.ts` (módulo puro), `lib/actions/members.ts` (`"use server"`), `test/actions/members.test.ts`

> Mesma separação do Task 10: cores num módulo puro (testáveis, recebem `ctx` explícito), actions no arquivo `"use server"`.

- [ ] **Step 1: Testes dos cores — falhando**

`test/actions/members.test.ts`:

```typescript
import { describe, it, expect, beforeEach, vi } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { inviteCore, acceptInviteCore, revokeInviteCore, removeMemberCore } from "../../lib/actions/members.core";
import { seedTwoWorkspaces, WS_A, USER_A, USER_B } from "../helpers/seed";

beforeEach(seedTwoWorkspaces);

const ownerCtx = { workspaceId: WS_A, role: "OWNER" as const, userId: USER_A };

describe("convites e membros", () => {
  it("inviteCore cria convite PENDING com expiração e revoga PENDING anterior do mesmo email", async () => {
    const i1 = await inviteCore(ownerCtx, "c@example.com");
    const i2 = await inviteCore(ownerCtx, "c@example.com");
    const old = await basePrisma.invite.findUnique({ where: { id: i1.id } });
    expect(old?.status).toBe("REVOKED");
    expect(i2.status).toBe("PENDING");
    expect(i2.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("acceptInviteCore exige email correspondente", async () => {
    const inv = await inviteCore(ownerCtx, "c@example.com");
    const wrong = await basePrisma.user.create({ data: { id: "u_wrong", email: "outro@example.com" } });
    await expect(acceptInviteCore(inv.token, wrong.id, "outro@example.com")).rejects.toThrow();
  });

  it("acceptInviteCore cria membership quando email casa; idempotente", async () => {
    const inv = await inviteCore(ownerCtx, "c@example.com");
    const u = await basePrisma.user.create({ data: { id: "u_c", email: "c@example.com" } });
    const m1 = await acceptInviteCore(inv.token, u.id, "c@example.com");
    expect(m1.role).toBe("MEMBER");
    // idempotente: aceitar de novo não duplica
    const m2 = await acceptInviteCore(inv.token, u.id, "c@example.com");
    expect(m2.id).toBe(m1.id);
  });

  it("acceptInviteCore recusa convite expirado", async () => {
    const inv = await inviteCore(ownerCtx, "c@example.com");
    await basePrisma.invite.update({ where: { id: inv.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const u = await basePrisma.user.create({ data: { id: "u_c2", email: "c@example.com" } });
    await expect(acceptInviteCore(inv.token, u.id, "c@example.com")).rejects.toThrow();
  });

  it("removeMemberCore bloqueia remover o último OWNER e a si mesmo", async () => {
    await expect(removeMemberCore(ownerCtx, USER_A)).rejects.toThrow(); // a si mesmo
    await basePrisma.membership.create({ data: { workspaceId: WS_A, userId: USER_B, role: "MEMBER" } });
    await removeMemberCore(ownerCtx, USER_B);
    const m = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: WS_A, userId: USER_B } } });
    expect(m).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
npm test -- test/actions/members.test.ts
```

Expected: FAIL.

- [ ] **Step 3a: Implementar os cores em lib/actions/members.core.ts (módulo puro)**

```typescript
// lib/actions/members.core.ts  — SEM "use server"
import { randomBytes } from "node:crypto";
import { basePrisma } from "../prisma";
import type { WorkspaceCtx } from "../workspace";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function inviteCore(ctx: WorkspaceCtx, email: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER convida");
  const normalized = email.trim().toLowerCase();
  return basePrisma.$transaction(async (tx) => {
    await tx.invite.updateMany({
      where: { workspaceId: ctx.workspaceId, email: normalized, status: "PENDING" },
      data: { status: "REVOKED" },
    });
    return tx.invite.create({
      data: {
        workspaceId: ctx.workspaceId, email: normalized,
        token: randomBytes(24).toString("base64url"),
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    });
  });
}

export async function acceptInviteCore(token: string, userId: string, userEmail: string) {
  const invite = await basePrisma.invite.findUnique({ where: { token } });
  if (!invite || invite.status !== "PENDING") throw new Error("Convite inválido");
  if (invite.expiresAt.getTime() < Date.now()) throw new Error("Convite expirado");
  if (invite.email !== userEmail.trim().toLowerCase()) throw new Error("Este convite é para outro e-mail");

  // idempotente: se já é membro, retorna o membership existente
  const existing = await basePrisma.membership.findUnique({
    where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId } },
  });
  if (existing) return existing;

  return basePrisma.$transaction(async (tx) => {
    const m = await tx.membership.create({ data: { workspaceId: invite.workspaceId, userId, role: "MEMBER" } });
    await tx.invite.update({ where: { id: invite.id }, data: { status: "ACCEPTED", acceptedAt: new Date(), acceptedByUserId: userId } });
    return m;
  });
}

export async function revokeInviteCore(ctx: WorkspaceCtx, inviteId: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER revoga");
  await basePrisma.invite.updateMany({ where: { id: inviteId, workspaceId: ctx.workspaceId, status: "PENDING" }, data: { status: "REVOKED" } });
}

export async function removeMemberCore(ctx: WorkspaceCtx, targetUserId: string) {
  if (ctx.role !== "OWNER") throw new Error("Apenas o OWNER remove membros");
  if (targetUserId === ctx.userId) throw new Error("Use 'sair do espaço' para se remover");
  const target = await basePrisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: targetUserId } } });
  if (!target) throw new Error("Não é membro");
  if (target.role === "OWNER") {
    const owners = await basePrisma.membership.count({ where: { workspaceId: ctx.workspaceId, role: "OWNER" } });
    if (owners <= 1) throw new Error("Não é possível remover o último OWNER");
  }
  await basePrisma.membership.delete({ where: { workspaceId_userId: { workspaceId: ctx.workspaceId, userId: targetUserId } } });
}
```

- [ ] **Step 3b: Implementar as actions em lib/actions/members.ts (`"use server"`)**

```typescript
// lib/actions/members.ts
"use server";
import { revalidatePath } from "next/cache";
import { basePrisma } from "../prisma";
import { requireOwner, requireWorkspace } from "../workspace";
import { inviteCore, revokeInviteCore, removeMemberCore } from "./members.core";

export async function inviteToWorkspace(email: string) {
  const inv = await inviteCore(await requireOwner(), email);
  revalidatePath("/mais/espacos");
  return inv;
}
export async function revokeInvite(inviteId: string) {
  await revokeInviteCore(await requireOwner(), inviteId);
  revalidatePath("/mais/espacos");
}
export async function removeMember(userId: string) {
  await removeMemberCore(await requireOwner(), userId);
  revalidatePath("/mais/espacos");
}
export async function listMembers() {
  const ctx = await requireWorkspace();
  const ms = await basePrisma.membership.findMany({ where: { workspaceId: ctx.workspaceId }, include: { user: true }, orderBy: { createdAt: "asc" } });
  return ms.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email, role: m.role }));
}

/** Convites PENDING do espaço ativo (pra renderizar o link copiável). */
export async function listInvites() {
  const ctx = await requireWorkspace();
  const invites = await basePrisma.invite.findMany({
    where: { workspaceId: ctx.workspaceId, status: "PENDING" }, orderBy: { createdAt: "desc" },
  });
  return invites.map((i) => ({ id: i.id, email: i.email, token: i.token, expiresAt: i.expiresAt }));
}
```

- [ ] **Step 4: Rodar e ver passar**

```bash
npm test -- test/actions/members.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/actions/members.core.ts lib/actions/members.ts test/actions/members.test.ts
git commit -m "feat: server actions de membros e convites (vinculado ao email)"
```

---

## Task 12: UI mínima

**Files:**
- Create: `app/(auth)/login/page.tsx`, `app/(app)/layout.tsx`, `app/(app)/dashboard/page.tsx`, `app/(app)/mais/espacos/page.tsx`, `app/onboarding/page.tsx`, `app/invite/[token]/page.tsx`
- Modify: `app/page.tsx` (redirect raiz → /dashboard)

UI mínima e mobile-first. Sem TanStack/Recharts. Componentes server + Server Actions via `<form action={...}>`.

- [ ] **Step 1: Raiz redireciona pra dashboard**

`app/page.tsx`:

```tsx
import { redirect } from "next/navigation";
export default function Home() { redirect("/dashboard"); }
```

- [ ] **Step 2: Login**

`app/(auth)/login/page.tsx`:

```tsx
import { signIn } from "@/lib/auth";

export default function Login() {
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <form action={async () => { "use server"; await signIn("google", { redirectTo: "/api/post-login" }); }}>
        <button className="rounded-lg border px-6 py-3 text-base font-medium shadow-sm">
          Entrar com Google
        </button>
      </form>
    </main>
  );
}
```

- [ ] **Step 3: Shell autenticado (gate + seletor + tab bar skeleton)**

`app/(app)/layout.tsx`:

```tsx
import { requireWorkspace } from "@/lib/workspace";
import { listWorkspaces, switchWorkspace } from "@/lib/actions/workspaces";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireWorkspace(); // gate; redireciona se inválido
  const spaces = await listWorkspaces();
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="flex items-center gap-2 border-b p-3">
        <form action={async (fd: FormData) => { "use server"; await switchWorkspace(String(fd.get("ws"))); }}>
          <select name="ws" defaultValue={ctx.workspaceId} className="rounded border px-2 py-1 text-sm">
            {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="ml-2 text-sm underline">trocar</button>
        </form>
      </header>
      <main className="flex-1 p-4">{children}</main>
      <nav className="grid grid-cols-5 border-t text-center text-xs">
        {["Início", "Lançamentos", "+", "Contas", "Mais"].map((t) => (
          <span key={t} className="py-2 text-gray-400">{t === "Mais" ? <a href="/mais/espacos" className="text-black">Mais</a> : t}</span>
        ))}
      </nav>
    </div>
  );
}
```

- [ ] **Step 4: Dashboard placeholder**

`app/(app)/dashboard/page.tsx`:

```tsx
export default function Dashboard() {
  return <p className="text-gray-500">Dashboard em breve (Fase 6). A Fase 0 entrega espaços e isolamento.</p>;
}
```

- [ ] **Step 5: Mais → Espaços**

`app/(app)/mais/espacos/page.tsx`:

```tsx
import { listWorkspaces, createWorkspace } from "@/lib/actions/workspaces";
import { listMembers, inviteToWorkspace, listInvites } from "@/lib/actions/members";

export default async function Espacos() {
  const spaces = await listWorkspaces();
  const members = await listMembers();
  const invites = await listInvites();
  return (
    <div className="space-y-6">
      <section>
        <h2 className="font-semibold mb-2">Espaços</h2>
        <ul className="text-sm">{spaces.map((s) => <li key={s.id}>{s.name} — {s.role}</li>)}</ul>
        <form action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "OTHER"); }} className="mt-2 flex gap-2">
          <input name="name" placeholder="Novo espaço" className="rounded border px-2 py-1 text-sm" required />
          <button className="rounded border px-3 text-sm">criar</button>
        </form>
      </section>
      <section>
        <h2 className="font-semibold mb-2">Membros</h2>
        <ul className="text-sm">{members.map((m) => <li key={m.userId}>{m.email} — {m.role}</li>)}</ul>
        <form action={async (fd: FormData) => { "use server"; await inviteToWorkspace(String(fd.get("email"))); }} className="mt-2 flex gap-2">
          <input name="email" type="email" placeholder="email@convidado" className="rounded border px-2 py-1 text-sm" required />
          <button className="rounded border px-3 text-sm">convidar</button>
        </form>
      </section>
      <section>
        <h2 className="font-semibold mb-2">Convites pendentes</h2>
        <ul className="text-sm space-y-1">
          {invites.map((i) => (
            <li key={i.id} className="break-all">
              {i.email} → <code>/invite/{i.token}</code>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
```

> O link completo é `${origin}/invite/<token>`. Na Fase 0 mostramos o caminho; um botão "copiar" client-side é polish de Fase 6.

- [ ] **Step 6: Onboarding e landing de convite**

`app/onboarding/page.tsx`:

```tsx
import { createWorkspace } from "@/lib/actions/workspaces";
export default function Onboarding() {
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <form action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "PERSONAL"); }} className="flex flex-col gap-2">
        <p className="text-sm">Você ainda não tem um espaço. Crie um:</p>
        <input name="name" defaultValue="Pessoal" className="rounded border px-2 py-1" required />
        <button className="rounded border px-3 py-2 text-sm">criar espaço</button>
      </form>
    </main>
  );
}
```

`app/invite/[token]/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { acceptInviteCore } from "@/lib/actions/members.core";
import { revalidatePath } from "next/cache";

export default async function InviteLanding({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=/invite/${token}`);
  async function accept() {
    "use server";
    await acceptInviteCore(token, session!.user!.id!, session!.user!.email!);
    revalidatePath("/", "layout");
    redirect("/api/post-login");
  }
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <form action={accept}>
        <button className="rounded border px-6 py-3">Aceitar convite</button>
      </form>
    </main>
  );
}
```

- [ ] **Step 7: Verificar typecheck e build**

```bash
npx tsc --noEmit
npm run build
```

Expected: sem erros de tipo. (Se o `<select onChange>` em Server Component reclamar, remova o `onChange` — o submit é pelo botão "trocar".)

- [ ] **Step 8: Commit**

```bash
git add app/
git commit -m "feat: UI mínima (login, shell, espaços, onboarding, convite)"
```

---

## Task 13: README (Google OAuth) + smoke manual + suíte final

**Files:**
- Create: `README.md`

- [ ] **Step 1: README com o setup do Google OAuth**

`README.md`:

```markdown
# App Finanças — Fase 0

## Rodar local
1. `docker compose up -d` (aguarde healthy)
2. `npm install`
3. `npx prisma migrate deploy`
4. `npx auth secret --raw` → cole em `AUTH_SECRET` no `.env`
5. Configure o Google OAuth (abaixo) e preencha `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET`
6. `npm run dev` → http://localhost:3000
7. Testes: `npm test` (precisa de Docker rodando)

## Google OAuth (dev)
1. https://console.cloud.google.com/ → criar projeto `app-financas`.
2. APIs e serviços → Tela de permissão OAuth → **External** → preencher nome/e-mails → adicionar **test user** `jeanenglished@gmail.com`.
3. Credenciais → Criar → **ID do cliente OAuth** → **Aplicativo da Web**.
   - JavaScript origins: `http://localhost:3000`
   - Redirect URI: `http://localhost:3000/api/auth/callback/google`
4. Copiar Client ID/Secret → `.env`.
```

- [ ] **Step 2: Rodar a suíte completa**

```bash
npm test
```

Expected: todos os arquivos de teste PASS (harness, tenant a, rls b, bootstrap, require, workspaces, members).

- [ ] **Step 3: Smoke manual (com credenciais Google)**

```bash
docker compose up -d
npm run dev
```

Checklist no navegador:
- Login com Google → cai em `/dashboard` (espaço "Pessoal" criado automaticamente).
- Mais → Espaços: criar "Empresa" → vira ativo.
- Trocar de volta pra "Pessoal" pelo seletor.
- Convidar um e-mail → gerar `/invite/<token>` → aceitar com outra conta (e-mail correspondente) → vira membro só daquele espaço.

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: README + setup Google OAuth (Fase 0 completa)"
```

---

## Definition of Done (Fase 0)

- [ ] `docker compose up` + `prisma migrate deploy` → DB pronto com RLS ativo (`app_user` não-superuser).
- [ ] Login Google funciona; 1º login cria "Pessoal" + OWNER; cookie resolvido no `/api/post-login`.
- [ ] Criar "Empresa", alternar pelo seletor (sem vazar UI do espaço anterior — `revalidatePath('/', 'layout')`).
- [ ] Convite vinculado ao e-mail (link copiável); aceitar vira membro só daquele espaço; revogar funciona.
- [ ] `removeMember` / `transferOwnership` / regra de último OWNER OK.
- [ ] **Suíte de isolamento verde**: camada (a) extension + camada (b) RLS fail-closed + raw scoping + bootstrap + resolução de cookie + actions.
- [ ] `npx tsc --noEmit` e `npm run build` limpos.

---

## Notas de refinamento (vs. spec)

- **`withWorkspace` é o mecanismo concreto do §5.3**: a GUC NÃO pode ser setada dentro do `$extends` (roda em outra conexão do pool) — por isso a interactive transaction com `set_config` como 1º statement e o `$extends` aplicado no **tx client**.
- **Role `app_user` não-superuser** é obrigatório: superuser ignora RLS. `FORCE ROW LEVEL SECURITY` faz o dono obedecer às policies.
- **Raw dentro de `withWorkspace` é seguro** (RLS escopa) — refina o "raw proibido" do spec; raw no `basePrisma` é fail-closed (0 linhas).
- **`findUnique`/`update`/`delete` por id passam direto** (where unique não comporta `workspaceId` composto sem `@@unique([id, workspaceId])`): a **RLS** é quem escopa — cross-tenant vira `null` (find) ou `P2025`/0 linhas (update/delete). A extension foca em injetar `workspaceId` nos `where` arbitrários (reads/Many) e no `data` dos creates. Se a extension não se aplicar dentro da transação (spike), o fallback é passar `workspaceId` explícito nos creates.
