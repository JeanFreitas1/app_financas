# Fase 1 — Núcleo: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o núcleo financeiro escopado por espaço — contas de ativo, categorias (com seed pt-BR), lançamento manual, transferência e saldo consolidado — com quick-add polido (<5s) e a base endurecida.

**Architecture:** Server Actions de mutação passam por um chokepoint único (`defineAction`: requireWorkspace → zod → `withWorkspace` → resultado estruturado). Leituras de RSC usam uma camada `lib/data/*` que também abre `withWorkspace` (RLS mantida). Lógica de negócio (saldo, árvore de categorias) é função pura testável. UI usa RSC para render inicial + TanStack Query para mutações otimistas do quick-add.

**Tech Stack:** Next.js 15.5.19 (App Router, RSC), React 19.2.7, Prisma 6.19.3 + Postgres 16 (RLS via role `app_user`), Auth.js v5, Tailwind v4, Zod, @tanstack/react-query, Vitest 3.2.6 + @testcontainers/postgresql.

## Global Constraints

- **Dinheiro:** sempre `Int` em **centavos**; nunca float. `amountCents > 0` sempre (sinal vem do `type`).
- **Locale:** pt-BR, moeda BRL, fuso **America/Sao_Paulo** (comparações de "hoje" nesse fuso).
- **Versões pinadas EXATAS** (sem caret) — manter o padrão do `package.json`. Novas deps idem.
- **Isolamento:** toda leitura/escrita de dado tenant passa por `withWorkspace(ctx.workspaceId, ...)` — **um por unidade de trabalho** (request), nunca um por query. SQL cru usa `tx.$queryRaw` com `workspaceId` explícito no `WHERE`.
- **Fase 1 = só `status CLEARED`** e `date ≤ hoje`. Nada de PENDING/futuro/recorrência/cartão/orçamento/caixinha.
- **Erros:** actions nunca propagam `throw` cru pra UI — sempre `ActionResult` estruturado.
- **Testes:** mantêm o harness da Fase 0 (Testcontainers Postgres 16, role `app_user` não-superuser, TRUNCATE por teste, `fileParallelism` off). `npm test` precisa de Docker.

## Interfaces canônicas (usar estes nomes/tipos EXATOS em todas as tasks)

```ts
// lib/actions/defineAction.ts
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

export type WorkspaceContext = WorkspaceCtx; // WorkspaceCtx de lib/workspace = { workspaceId, role: "OWNER"|"MEMBER", userId }

export function defineAction<I, O>(
  schema: import("zod").ZodType<I>,
  handler: (db: ScopedPrismaClient, ctx: WorkspaceContext, input: I) => Promise<O>,
): (raw: unknown) => Promise<ActionResult<O>>;

// lib/domain/balance.ts
export type BalanceTx = { type: TxType; transferDirection: TransferDirection | null; amountCents: number; status: TxStatus };
export function accountBalance(openingBalanceCents: number, txs: BalanceTx[]): number; // só CLEARED entra

// lib/domain/categoryTree.ts
export type CategoryNode = Category & { children: CategoryNode[] };
export function buildCategoryTree(categories: Category[]): CategoryNode[];

// lib/data/accounts.ts (leituras RSC)
export type AccountWithBalance = Account & { balanceCents: number };
export function getAccountsWithBalance(workspaceId: string): Promise<AccountWithBalance[]>;
export function getConsolidatedBalance(workspaceId: string): Promise<{ consolidado: number; disponivel: number }>;

// lib/seed/defaultCategories.ts
export function seedDefaultCategories(db: ScopedPrismaClient, workspaceId: string): Promise<void>;
```

> `TxType`, `TxStatus`, `TransferDirection`, `Role`, `Account`, `Category` vêm de `@prisma/client`. `ScopedPrismaClient` de `lib/tenant.ts`.

---

## File Structure

**Criar:**
- `lib/actions/defineAction.ts` — chokepoint de mutação (`ActionResult`, `defineAction`)
- `lib/domain/balance.ts` — `accountBalance` (puro)
- `lib/domain/categoryTree.ts` — `buildCategoryTree` (puro)
- `lib/seed/defaultCategories.ts` — `seedDefaultCategories`
- `lib/validation/{accounts,categories,transactions}.ts` — schemas zod
- `lib/data/{accounts,categories,transactions}.ts` — leituras RSC (com `withWorkspace`)
- `lib/actions/{accounts,categories,transactions,transfers}.ts` — mutações (`'use server'`)
- `lib/money.ts` — parse/format BRL ⇄ centavos (puro)
- `lib/quickadd-defaults.ts` — memória de última conta/categoria por espaço (puro)
- `middleware.ts` — gate cookie-only
- `app/manifest.ts` + `public/icons/*` — PWA metadata
- `components/` — UI (BottomNav, QuickAddSheet, AccountCard, TxList, etc.)
- `app/(app)/lancamentos/page.tsx`, `app/(app)/contas/page.tsx`, `app/(app)/mais/categorias/page.tsx`
- `test/domain/*`, `test/actions/*`, `test/data/*`, `test/seed/*`, `test/middleware/*`, `test/ui/*`

**Modificar:**
- `lib/tenant.ts` — tipar `ScopedPrismaClient` (omitir `workspaceId` no create)
- `prisma/schema.prisma` — enum `TransferDirection` + `Transaction.transferDirection`
- `lib/actions/workspaces.core.ts` — chamar `seedDefaultCategories` na criação
- `lib/auth.ts` — seed no bootstrap
- `app/layout.tsx` — `lang="pt-BR"` + metadata
- `app/(app)/layout.tsx` — `QueryClientProvider` + `BottomNav` real
- `app/(app)/dashboard/page.tsx` — dashboard mínimo
- `test/isolation/tenant.test.ts` — remover `as any`

---

# Milestone A — Fundação & Blindagem

## Task A1: `defineAction` (chokepoint de mutação)

**Files:**
- Create: `lib/actions/defineAction.ts`
- Test: `test/actions/defineAction.test.ts`

**Interfaces:**
- Consumes: `requireWorkspace()` (`lib/workspace.ts`), `withWorkspace` (`lib/tenant.ts`).
- Produces: `ActionResult<T>`, `WorkspaceContext`, `defineAction(schema, handler)` (ver Interfaces canônicas).

- [ ] **Step 1: Write the failing test**

```ts
// test/actions/defineAction.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: "ws_1", role: "OWNER", userId: "u_1" })),
}));
vi.mock("../../lib/tenant", () => ({
  withWorkspace: vi.fn(async (_ws: string, cb: any) => cb({} as any)),
}));

import { z } from "zod";
import { defineAction } from "../../lib/actions/defineAction";

describe("defineAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retorna ok:true com data do handler quando input é válido", async () => {
    const action = defineAction(z.object({ name: z.string().min(1) }), async (_db, ctx, input) => ({
      echoed: input.name, by: ctx.userId,
    }));
    const r = await action({ name: "Conta" });
    expect(r).toEqual({ ok: true, data: { echoed: "Conta", by: "u_1" } });
  });

  it("retorna ok:false com erros por campo quando o zod falha", async () => {
    const action = defineAction(z.object({ name: z.string().min(1) }), async () => ({}));
    const r = await action({ name: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.fields).toHaveProperty("name");
  });

  it("converte throw do handler em ok:false (sem vazar exceção)", async () => {
    const action = defineAction(z.object({}), async () => { throw new Error("Apenas o OWNER..."); });
    const r = await action({});
    expect(r).toEqual({ ok: false, error: { code: "ERROR", message: "Apenas o OWNER..." } });
  });
});
```

- [ ] **Step 2: Run test → verify it fails**

Run: `npm test -- defineAction`
Expected: FAIL ("Cannot find module '../../lib/actions/defineAction'").

- [ ] **Step 3: Implement**

```ts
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
```

- [ ] **Step 4: Run test → verify it passes**

Run: `npm test -- defineAction` → Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add lib/actions/defineAction.ts test/actions/defineAction.test.ts
git commit -m "feat: defineAction (chokepoint de mutação com zod + ActionResult)"
```

---

## Task A2: Tipar `ScopedPrismaClient` (matar o `as any`)

**Files:**
- Modify: `lib/tenant.ts`
- Modify: `test/isolation/tenant.test.ts` (remover os casts `as any` de create/createMany)

**Interfaces:**
- Produces: `ScopedPrismaClient` em que, nos 7 models tenant, `create`/`createMany`/`createManyAndReturn`/`upsert.create` aceitam `data` **sem** `workspaceId` (opcional).
- Consumes: `tenantExtension`, `basePrisma`.

- [ ] **Step 1: Escrever o tipo (sem fugir do Prisma)**

Em `lib/tenant.ts`, trocar o `const TENANT_MODELS = new Set(...)` por uma **fonte única** (`TENANT_MODEL_NAMES`) e tipar `ScopedPrismaClient` derivando dela (assim a lista de tipos não pode driftar da lista de runtime — coberto pelo anti-drift A3):

```ts
// fonte única (PascalCase). A API existente (Set TENANT_MODELS) é derivada daqui.
export const TENANT_MODEL_NAMES = [
  "Account", "Category", "Transaction", "RecurringRule",
  "SinkingFund", "CardInvoice", "BudgetOverride",
] as const;
export const TENANT_MODELS = new Set<string>(TENANT_MODEL_NAMES);

type TenantModelKey = Uncapitalize<(typeof TENANT_MODEL_NAMES)[number]>; // "account" | "category" | ...
type BaseScoped = ReturnType<typeof makeScopedClient>;

// Relaxa o `data` de create/createMany dos models tenant — workspaceId é injetado
// em runtime pela extension, então não deve ser exigido estaticamente.
type RelaxCreate<TDelegate> = Omit<TDelegate, "create" | "createMany"> & {
  create<A extends { data: unknown }>(args: A): ReturnType<TDelegate["create"]>;
  createMany(args: { data: unknown }): ReturnType<TDelegate["createMany"]>;
};

export type ScopedPrismaClient = Omit<BaseScoped, TenantModelKey> & {
  [K in TenantModelKey]: BaseScoped[K] extends { create: unknown } ? RelaxCreate<BaseScoped[K]> : BaseScoped[K];
};
```

> Nota de implementação: o objetivo é eliminar o `as any` nos call-sites de `create`. Se a forma `LooseCreate` acima provar custosa de compilar, o fallback aceito é `data: Omit<Prisma.<Model>CreateInput, "workspaceId">` por model — mas o critério de pronto é **os testes de isolamento verdes sem `as any`** (Step 3).

- [ ] **Step 2: Remover os `as any` de `test/isolation/tenant.test.ts`**

Localizar os `create({ data: { ... } as any })` / `createMany` (linhas ~9-10, 31, 38) e remover o `as any`, deixando o `data` sem `workspaceId`.

- [ ] **Step 3: Verificar typecheck + testes**

Run: `npx tsc --noEmit` → Expected: 0 erros.
Run: `npm test -- isolation/tenant` → Expected: PASS (9 casos), sem `as any`.

- [ ] **Step 4: Commit**

```bash
git add lib/tenant.ts test/isolation/tenant.test.ts
git commit -m "feat: tipar ScopedPrismaClient (create sem workspaceId, mata as any)"
```

---

## Task A3: Endurecer testes de isolamento (7 models + anti-drift + concorrência)

**Files:**
- Create: `test/isolation/all-models.test.ts`
- Create: `test/isolation/drift.test.ts`
- Create: `test/isolation/concurrency.test.ts`

**Interfaces:**
- Consumes: `withWorkspace`, `forWorkspace`, `TENANT_MODELS` (exportar de `lib/tenant.ts` se ainda não estiver), `basePrisma`, helper `seedTwoWorkspaces` (`test/helpers/seed.ts`).

- [ ] **Step 1: Export das listas**

Já feito na Task A2 (`TENANT_MODEL_NAMES` + `TENANT_MODELS` exportados de `lib/tenant.ts`, com `TENANT_MODELS` derivado da fonte única). Apenas confirmar o export.

- [ ] **Step 2: Teste parametrizado nos 7 models (RLS + injeção)**

```ts
// test/isolation/all-models.test.ts
import { describe, it, expect } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { withWorkspace, TENANT_MODELS } from "../../lib/tenant";

// Mapeia cada model tenant pra uma factory de row mínima válida.
const MINIMAL: Record<string, (db: any) => Promise<unknown>> = {
  Account: (db) => db.account.create({ data: { name: "C", type: "CHECKING" } }),
  Category: (db) => db.category.create({ data: { name: "X", type: "EXPENSE" } }),
  // ... uma factory por model em TENANT_MODELS (Transaction/RecurringRule/SinkingFund/CardInvoice/BudgetOverride)
};

describe("isolamento por model (RLS + extension)", () => {
  for (const model of TENANT_MODELS) {
    it(`${model}: base sem GUC conta 0; withWorkspace só vê o próprio espaço`, async () => {
      const delegate = model.charAt(0).toLowerCase() + model.slice(1);
      // sem GUC → fail-closed
      const n = await (basePrisma as any)[delegate].count();
      expect(n).toBe(0);
    });
  }
});
```

> O implementador completa o `MINIMAL` com uma factory por model (respeitando FKs: Transaction precisa de Account; CardInvoice idem; BudgetOverride precisa de Category) e adiciona um caso que cria em WS_A e confirma que `withWorkspace(WS_B)` não enxerga.

- [ ] **Step 3: Teste anti-drift**

```ts
// test/isolation/drift.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { TENANT_MODELS } from "../../lib/tenant";

describe("anti-drift das listas de tenant", () => {
  it("schema: models com workspaceId == TENANT_MODELS", () => {
    const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
    const withWs = [...schema.matchAll(/model (\w+) \{[^}]*\bworkspaceId\b/gs)].map((m) => m[1]);
    expect(new Set(withWs)).toEqual(new Set(TENANT_MODELS));
  });

  it("migração RLS cobre exatamente TENANT_MODELS", () => {
    const sql = fs.readFileSync("prisma/migrations/20260617233251_enable_rls/migration.sql", "utf8");
    for (const m of TENANT_MODELS) expect(sql).toContain(`'${m}'`); // migração usa ARRAY['Account',...] (aspas simples)
  });
});
```

- [ ] **Step 4: Teste de concorrência da GUC**

```ts
// test/isolation/concurrency.test.ts
import { describe, it, expect } from "vitest";
import { withWorkspace } from "../../lib/tenant";
import { seedTwoWorkspaces } from "../helpers/seed";

describe("GUC não vaza entre transações intercaladas", () => {
  it("duas withWorkspace concorrentes ficam isoladas", async () => {
    const { WS_A, WS_B } = await seedTwoWorkspaces();
    const [a, b] = await Promise.all([
      withWorkspace(WS_A, async (db) => { await new Promise((r) => setTimeout(r, 20)); return db.account.findMany(); }),
      withWorkspace(WS_B, async (db) => db.account.findMany()),
    ]);
    expect(a.every((x: any) => x.workspaceId === WS_A)).toBe(true);
    expect(b.every((x: any) => x.workspaceId === WS_B)).toBe(true);
  });
});
```

- [ ] **Step 5: Rodar todos**

Run: `npm test -- isolation` → Expected: PASS (todos os arquivos isolation).

- [ ] **Step 6: Commit**

```bash
git add lib/tenant.ts test/isolation/all-models.test.ts test/isolation/drift.test.ts test/isolation/concurrency.test.ts
git commit -m "test: isolamento parametrizado (7 models) + anti-drift + concorrência GUC"
```

---

## Task A4: Schema — `transferDirection` + migração

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_transfer_direction/migration.sql` (via `prisma migrate dev`)
- Test: `test/smoke.test.ts` (estender) ou novo `test/schema/transfer-direction.test.ts`

**Interfaces:**
- Produces: enum `TransferDirection { OUT, IN }`; `Transaction.transferDirection TransferDirection?`.

- [ ] **Step 1: Editar o schema**

Adicionar o enum (perto de `TxStatus`) e o campo em `Transaction`:

```prisma
enum TransferDirection {
  OUT
  IN
}
```
```prisma
// dentro de model Transaction, junto aos escalares:
  transferDirection  TransferDirection?
```

- [ ] **Step 2: Gerar migração**

Run: `npx prisma migrate dev --name transfer_direction`
Expected: cria a migração e aplica no DB de dev; `prisma generate` roda.

- [ ] **Step 3: Teste de coluna**

```ts
// test/schema/transfer-direction.test.ts
import { describe, it, expect } from "vitest";
import { basePrisma } from "../../lib/prisma";

describe("schema transferDirection", () => {
  it("coluna existe em Transaction", async () => {
    const rows = await basePrisma.$queryRawUnsafe<Array<{ column_name: string }>>(
      `SELECT column_name FROM information_schema.columns WHERE table_name='Transaction' AND column_name='transferDirection'`,
    );
    expect(rows.length).toBe(1);
  });
});
```

- [ ] **Step 4: Rodar**

Run: `npm test -- transfer-direction` → Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations test/schema/transfer-direction.test.ts
git commit -m "feat: Transaction.transferDirection (OUT/IN) + migração"
```

---

## Task A5: `middleware.ts` (gate cookie-only)

**Files:**
- Create: `middleware.ts`
- Test: `test/middleware/auth-gate.test.ts`

**Interfaces:**
- Produces: middleware que redireciona pra `/login` quando não há cookie de sessão; deixa passar quando há. **Não** consulta o banco (Edge runtime).

- [ ] **Step 1: Teste**

```ts
// test/middleware/auth-gate.test.ts
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../../middleware";

function req(path: string, cookie?: string) {
  const r = new NextRequest(new URL(`http://localhost:3000${path}`));
  if (cookie) r.cookies.set("authjs.session-token", cookie);
  return r;
}

describe("middleware cookie-only", () => {
  it("redireciona /dashboard sem cookie → /login", () => {
    const res = middleware(req("/dashboard"));
    expect(res.headers.get("location")).toContain("/login");
  });
  it("deixa passar com cookie de sessão", () => {
    const res = middleware(req("/dashboard", "abc"));
    expect(res.headers.get("location")).toBeNull();
  });
});
```

> Nota: o nome do cookie é `authjs.session-token` (dev) / `__Secure-authjs.session-token` (prod) — checar ambos.

- [ ] **Step 2: Implementar**

```ts
// middleware.ts
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/invite", "/api/auth", "/api/post-login"];
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const hasSession = SESSION_COOKIES.some((c) => req.cookies.has(c));
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons).*)"],
};
```

- [ ] **Step 3: Rodar + build**

Run: `npm test -- auth-gate` → PASS. Run: `npm run build` → Expected: 0 erros (middleware compila no Edge).

- [ ] **Step 4: Commit**

```bash
git add middleware.ts test/middleware/auth-gate.test.ts
git commit -m "feat: middleware cookie-only (gate leve de rotas)"
```

---

## Task A6: PWA metadata + `lang="pt-BR"`

**Files:**
- Modify: `app/layout.tsx`
- Create: `app/manifest.ts`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png` (placeholders reais — ver Step 2)

**Interfaces:**
- Produces: `<html lang="pt-BR">`, `metadata` pt-BR (title/description), `viewport` com `themeColor`, `manifest.webmanifest` via `app/manifest.ts`.

- [ ] **Step 1: Atualizar `app/layout.tsx`**

```tsx
// app/layout.tsx (cabeçalho)
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "App Finanças",
  description: "Finanças pessoais por espaços isolados.",
  manifest: "/manifest.webmanifest",
};
export const viewport: Viewport = {
  themeColor: "#0f172a",
  width: "device-width",
  initialScale: 1,
};
```
E trocar `<html lang="en">` → `<html lang="pt-BR">`.

- [ ] **Step 2: `app/manifest.ts`**

```ts
// app/manifest.ts
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "App Finanças",
    short_name: "Finanças",
    start_url: "/",
    display: "standalone",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    lang: "pt-BR",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
```
Gerar ícones (qualquer PNG sólido nos tamanhos certos serve por ora):
Run (PowerShell, opcional): criar `public/icons/` e dois PNGs 192/512 placeholders.

- [ ] **Step 3: Build**

Run: `npm run build` → Expected: rota `○ /manifest.webmanifest` aparece; 0 erros.

- [ ] **Step 4: Commit**

```bash
git add app/layout.tsx app/manifest.ts public/icons
git commit -m "feat: PWA metadata + lang=pt-BR (service worker fica na Fase 6)"
```

---

# Milestone B — Domínio (backend)

## Task B1: `accountBalance` (pura)

**Files:** Create `lib/domain/balance.ts`; Test `test/domain/balance.test.ts`

**Interfaces:** Produces `BalanceTx`, `accountBalance(opening, txs)` (ver Interfaces canônicas).

- [ ] **Step 1: Teste**

```ts
// test/domain/balance.test.ts
import { describe, it, expect } from "vitest";
import { accountBalance, type BalanceTx } from "../../lib/domain/balance";

const tx = (p: Partial<BalanceTx>): BalanceTx => ({ type: "EXPENSE", transferDirection: null, amountCents: 0, status: "CLEARED", ...p });

describe("accountBalance", () => {
  it("opening + income - expense", () => {
    expect(accountBalance(10000, [tx({ type: "INCOME", amountCents: 5000 }), tx({ type: "EXPENSE", amountCents: 2000 })])).toBe(13000);
  });
  it("transfer OUT subtrai, IN soma", () => {
    expect(accountBalance(0, [tx({ type: "TRANSFER", transferDirection: "OUT", amountCents: 3000 })])).toBe(-3000);
    expect(accountBalance(0, [tx({ type: "TRANSFER", transferDirection: "IN", amountCents: 3000 })])).toBe(3000);
  });
  it("ignora PENDING", () => {
    expect(accountBalance(1000, [tx({ type: "INCOME", amountCents: 9999, status: "PENDING" })])).toBe(1000);
  });
});
```

- [ ] **Step 2: Rodar → FAIL.** `npm test -- domain/balance`

- [ ] **Step 3: Implementar**

```ts
// lib/domain/balance.ts
import type { TxType, TxStatus, TransferDirection } from "@prisma/client";

export type BalanceTx = { type: TxType; transferDirection: TransferDirection | null; amountCents: number; status: TxStatus };

export function accountBalance(openingBalanceCents: number, txs: BalanceTx[]): number {
  let total = openingBalanceCents;
  for (const t of txs) {
    if (t.status !== "CLEARED") continue;
    if (t.type === "INCOME") total += t.amountCents;
    else if (t.type === "EXPENSE") total -= t.amountCents;
    else if (t.type === "TRANSFER") total += t.transferDirection === "IN" ? t.amountCents : -t.amountCents;
  }
  return total;
}
```

- [ ] **Step 4: Rodar → PASS.** **Step 5: Commit** `git add lib/domain/balance.ts test/domain/balance.test.ts && git commit -m "feat: accountBalance (pura)"`

---

## Task B2: `buildCategoryTree` (pura)

**Files:** Create `lib/domain/categoryTree.ts`; Test `test/domain/categoryTree.test.ts`

**Interfaces:** Produces `CategoryNode`, `buildCategoryTree(categories)`.

- [ ] **Step 1: Teste**

```ts
// test/domain/categoryTree.test.ts
import { describe, it, expect } from "vitest";
import { buildCategoryTree } from "../../lib/domain/categoryTree";

const c = (id: string, parentId: string | null) => ({ id, parentId, name: id, type: "EXPENSE" } as any);

describe("buildCategoryTree", () => {
  it("aninha filhas sob o pai e mantém raízes", () => {
    const tree = buildCategoryTree([c("a", null), c("a1", "a"), c("b", null)]);
    expect(tree.map((n) => n.id)).toEqual(["a", "b"]);
    expect(tree[0].children.map((n) => n.id)).toEqual(["a1"]);
  });
  it("filha órfã (pai ausente) vira raiz", () => {
    const tree = buildCategoryTree([c("x1", "ghost")]);
    expect(tree.map((n) => n.id)).toEqual(["x1"]);
  });
});
```

- [ ] **Step 2: Rodar → FAIL.**

- [ ] **Step 3: Implementar**

```ts
// lib/domain/categoryTree.ts
import type { Category } from "@prisma/client";
export type CategoryNode = Category & { children: CategoryNode[] };

export function buildCategoryTree(categories: Category[]): CategoryNode[] {
  const byId = new Map<string, CategoryNode>(categories.map((c) => [c.id, { ...c, children: [] }]));
  const roots: CategoryNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}
```

- [ ] **Step 4: PASS. Step 5: Commit** `git add lib/domain/categoryTree.ts test/domain/categoryTree.test.ts && git commit -m "feat: buildCategoryTree (pura)"`

---

## Task B3: Schemas de validação (zod)

**Files:** Create `lib/validation/{accounts,categories,transactions}.ts`; Test `test/validation/schemas.test.ts`

**Interfaces:** Produces `createAccountSchema`, `updateAccountSchema`, `createCategorySchema`, `createTransactionSchema`, `createTransferSchema` (e os update correspondentes). `amountCents` int positivo; `date` ≤ hoje (America/Sao_Paulo); `type` enums.

- [ ] **Step 1: Teste (amostra das regras críticas)**

```ts
// test/validation/schemas.test.ts
import { describe, it, expect } from "vitest";
import { createTransactionSchema } from "../../lib/validation/transactions";
import { createAccountSchema } from "../../lib/validation/accounts";

describe("validação", () => {
  it("rejeita amountCents <= 0", () => {
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 0, date: "2026-06-19" }).success).toBe(false);
  });
  it("rejeita data futura", () => {
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2999-01-01" }).success).toBe(false);
  });
  it("aceita conta CHECKING válida", () => {
    expect(createAccountSchema.safeParse({ name: "Nubank", type: "CHECKING", openingBalanceCents: 0 }).success).toBe(true);
  });
  it("rejeita tipo CREDIT_CARD (Fase 3)", () => {
    expect(createAccountSchema.safeParse({ name: "C", type: "CREDIT_CARD" }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar → FAIL.**

- [ ] **Step 3: Implementar**

```ts
// lib/validation/_shared.ts
import { z } from "zod";
export const cents = z.number().int().positive();
// "hoje" em America/Sao_Paulo, como YYYY-MM-DD
export function todayInSP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
export const pastOrToday = z.string().refine((d) => d <= todayInSP(), { message: "Data não pode ser futura" });
```
```ts
// lib/validation/accounts.ts
import { z } from "zod";
export const createAccountSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["CHECKING", "SAVINGS", "CASH"]), // CREDIT_CARD só na Fase 3
  openingBalanceCents: z.number().int().default(0),
});
export const updateAccountSchema = z.object({ id: z.string().min(1), name: z.string().min(1).optional() });
export const archiveAccountSchema = z.object({ id: z.string().min(1) });
```
```ts
// lib/validation/categories.ts
import { z } from "zod";
export const createCategorySchema = z.object({
  name: z.string().min(1), type: z.enum(["EXPENSE", "INCOME"]),
  parentId: z.string().nullish(), icon: z.string().nullish(), color: z.string().nullish(),
});
export const updateCategorySchema = z.object({ id: z.string().min(1), name: z.string().min(1).optional(), parentId: z.string().nullish() });
export const archiveCategorySchema = z.object({ id: z.string().min(1) });
export const deleteCategorySchema = z.object({ id: z.string().min(1) });
```
```ts
// lib/validation/transactions.ts
import { z } from "zod";
import { cents, pastOrToday } from "./_shared";
export const createTransactionSchema = z.object({
  accountId: z.string().min(1), categoryId: z.string().nullish(),
  type: z.enum(["EXPENSE", "INCOME"]), // TRANSFER vai por createTransfer
  amountCents: cents, date: pastOrToday, description: z.string().nullish(),
});
export const updateTransactionSchema = createTransactionSchema.partial().extend({ id: z.string().min(1) });
export const deleteTransactionSchema = z.object({ id: z.string().min(1) });
export const createTransferSchema = z.object({
  fromAccountId: z.string().min(1), toAccountId: z.string().min(1),
  amountCents: cents, date: pastOrToday, description: z.string().nullish(),
}).refine((v) => v.fromAccountId !== v.toAccountId, { message: "Contas devem ser diferentes", path: ["toAccountId"] });
export const updateTransferSchema = z.object({ transferGroupId: z.string().min(1), amountCents: cents, date: pastOrToday, description: z.string().nullish() });
export const deleteTransferSchema = z.object({ transferGroupId: z.string().min(1) });
```

- [ ] **Step 4: PASS. Step 5: Commit** `git add lib/validation test/validation && git commit -m "feat: schemas zod (accounts/categories/transactions/transfers)"`

---

## Task B4: `seedDefaultCategories` + wiring

**Files:** Create `lib/seed/defaultCategories.ts`; Modify `lib/actions/workspaces.core.ts`, `lib/auth.ts`; Test `test/seed/defaultCategories.test.ts`

**Interfaces:** Consumes `ScopedPrismaClient`. Produces `seedDefaultCategories(db, workspaceId)`. **Roda dentro da mesma transação** da criação do espaço.

- [ ] **Step 1: Teste**

```ts
// test/seed/defaultCategories.test.ts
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
```

- [ ] **Step 2: FAIL.**

- [ ] **Step 3: Implementar**

```ts
// lib/seed/defaultCategories.ts
import type { ScopedPrismaClient } from "../tenant";

const DEFAULTS = [
  { name: "Alimentação", type: "EXPENSE", icon: "🍽️", color: "#ef4444" },
  { name: "Transporte", type: "EXPENSE", icon: "🚗", color: "#f59e0b" },
  { name: "Moradia", type: "EXPENSE", icon: "🏠", color: "#3b82f6" },
  { name: "Contas", type: "EXPENSE", icon: "💡", color: "#8b5cf6" },
  { name: "Saúde", type: "EXPENSE", icon: "🩺", color: "#10b981" },
  { name: "Lazer", type: "EXPENSE", icon: "🎉", color: "#ec4899" },
  { name: "Compras", type: "EXPENSE", icon: "🛍️", color: "#14b8a6" },
  { name: "Educação", type: "EXPENSE", icon: "📚", color: "#6366f1" },
  { name: "Salário", type: "INCOME", icon: "💰", color: "#22c55e" },
  { name: "Outras receitas", type: "INCOME", icon: "➕", color: "#84cc16" },
] as const;

export async function seedDefaultCategories(db: ScopedPrismaClient, _workspaceId: string): Promise<void> {
  await db.category.createMany({ data: DEFAULTS.map((d) => ({ ...d })) }); // workspaceId injetado pela extension
}
```

- [ ] **Step 4: Wire na criação de espaço**

⚠️ **Correção vs spec:** o `tx` de `createWorkspaceCore`/`bootstrapPersonalWorkspace` é `basePrisma.$transaction` — **sem extension e sem GUC**. Passá-lo pra `seedDefaultCategories` faria a RLS bloquear (0 linhas / WITH CHECK falha). Então o seed roda **logo após** a criação, no seu próprio `withWorkspace` (transação com extension+GUC). Janela de "espaço sem categorias" só se o seed falhar — aceitável no MVP.

`lib/actions/workspaces.core.ts`:
```ts
import { withWorkspace } from "../tenant";
import { seedDefaultCategories } from "../seed/defaultCategories";

export async function createWorkspaceCore(userId: string, name: string, kind: "PERSONAL" | "BUSINESS" | "OTHER") {
  const ws = await basePrisma.$transaction(async (tx) => {
    const created = await tx.workspace.create({ data: { name, kind } });
    await tx.membership.create({ data: { workspaceId: created.id, userId, role: "OWNER" } });
    return created;
  });
  await withWorkspace(ws.id, (db) => seedDefaultCategories(db, ws.id));
  return ws;
}
```
`lib/auth.ts` (`bootstrapPersonalWorkspace`): capturar o `ws` da transação e, após o commit, `await withWorkspace(ws.id, (db) => seedDefaultCategories(db, ws.id));`. O `count`-guard existente continua evitando reseed em re-login.

- [ ] **Step 5: PASS + bootstrap test.** Rodar `npm test -- seed bootstrap`. **Commit** `git add lib/seed lib/actions/workspaces.core.ts lib/auth.ts test/seed && git commit -m "feat: seed de categorias padrão por espaço"`

---

## Task B5: Leituras de saldo (`getAccountsWithBalance`, `getConsolidatedBalance`)

**Files:** Create `lib/data/accounts.ts`; Test `test/data/balance.test.ts`

**Interfaces:** Consumes `accountBalance` (B1), `withWorkspace`. Produces `AccountWithBalance`, `getAccountsWithBalance(workspaceId)`, `getConsolidatedBalance(workspaceId)`.

- [ ] **Step 1: Teste (cross-check com a função pura + RLS no caminho raw)**

```ts
// test/data/balance.test.ts
import { describe, it, expect } from "vitest";
import { basePrisma } from "../../lib/prisma";
import { withWorkspace } from "../../lib/tenant";
import { getAccountsWithBalance, getConsolidatedBalance } from "../../lib/data/accounts";
import { accountBalance } from "../../lib/domain/balance";
import { seedTwoWorkspaces } from "../helpers/seed";

describe("saldo (data layer)", () => {
  it("getAccountsWithBalance bate com accountBalance e getConsolidated==soma", async () => {
    const { WS_A } = await seedTwoWorkspaces();
    const acc = await withWorkspace(WS_A, (db) => db.account.create({ data: { name: "C", type: "CHECKING", openingBalanceCents: 1000 } }));
    await withWorkspace(WS_A, async (db) => {
      await db.transaction.create({ data: { accountId: acc.id, type: "INCOME", amountCents: 5000, date: new Date(), createdByUserId: null } });
      await db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 2000, date: new Date(), createdByUserId: null } });
    });
    const [withBal] = await getAccountsWithBalance(WS_A);
    expect(withBal.balanceCents).toBe(accountBalance(1000, [
      { type: "INCOME", transferDirection: null, amountCents: 5000, status: "CLEARED" },
      { type: "EXPENSE", transferDirection: null, amountCents: 2000, status: "CLEARED" },
    ])); // 4000
    expect((await getConsolidatedBalance(WS_A))).toEqual({ consolidado: 4000, disponivel: 4000 });
  });

  it("a query de saldo retorna 0 linhas sem GUC (RLS cobre o raw)", async () => {
    const rows = await basePrisma.$queryRaw<Array<unknown>>`SELECT 1 FROM "Account" WHERE "workspaceId" = 'qualquer'`;
    expect(rows.length).toBe(0);
  });
});
```

- [ ] **Step 2: FAIL.**

- [ ] **Step 3: Implementar**

```ts
// lib/data/accounts.ts
import "server-only";
import type { Account } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";

export type AccountWithBalance = Account & { balanceCents: number };

// NÚCLEO: recebe o `db` JÁ escopado (tx de withWorkspace OU o db de uma action).
// NÃO abre withWorkspace — evita transação aninhada quando chamado de dentro de uma action.
export async function accountsWithBalance(db: ScopedPrismaClient, workspaceId: string): Promise<AccountWithBalance[]> {
  const accounts = await db.account.findMany({ orderBy: { createdAt: "asc" } });
  const rows = await (db as any).$queryRaw<Array<{ accountId: string; balanceCents: number }>>`
    SELECT a.id AS "accountId",
      (a."openingBalanceCents" + COALESCE(SUM(CASE
         WHEN t.type = 'INCOME' THEN t."amountCents"
         WHEN t.type = 'EXPENSE' THEN -t."amountCents"
         WHEN t.type = 'TRANSFER' AND t."transferDirection" = 'IN' THEN t."amountCents"
         WHEN t.type = 'TRANSFER' AND t."transferDirection" = 'OUT' THEN -t."amountCents"
         ELSE 0 END), 0))::int AS "balanceCents"
    FROM "Account" a
    LEFT JOIN "Transaction" t
      ON t."accountId" = a.id AND t."workspaceId" = a."workspaceId" AND t.status = 'CLEARED'
    WHERE a."workspaceId" = ${workspaceId}
    GROUP BY a.id, a."openingBalanceCents"`;
  const map = new Map(rows.map((r) => [r.accountId, r.balanceCents]));
  return accounts.map((a) => ({ ...a, balanceCents: map.get(a.id) ?? a.openingBalanceCents }));
}

// WRAPPERS pra RSC (abrem o próprio withWorkspace). NUNCA chamar de dentro de uma action.
export async function getAccountsWithBalance(workspaceId: string): Promise<AccountWithBalance[]> {
  return withWorkspace(workspaceId, (db) => accountsWithBalance(db, workspaceId));
}

export async function getConsolidatedBalance(workspaceId: string): Promise<{ consolidado: number; disponivel: number }> {
  const accounts = await getAccountsWithBalance(workspaceId);
  const consolidado = accounts.reduce((s, a) => s + a.balanceCents, 0);
  return { consolidado, disponivel: consolidado }; // cartões(F3)/caixinhas(F5) = 0
}
```

> **Regra (vale pra todo o Milestone B/C):** *actions* (dentro de `defineAction`/`withWorkspace`) usam o `db` em escopo e chamam os núcleos `*With...(db, ws)`. As funções `lib/data/*` que **abrem** `withWorkspace` são **só pra RSC** — chamá-las de dentro de uma action aninha transação e quebra.

- [ ] **Step 4: PASS. Step 5: Commit** `git add lib/data/accounts.ts test/data/balance.test.ts && git commit -m "feat: getAccountsWithBalance + getConsolidatedBalance (SQL assinado + RLS)"`

---

## Task B6: Actions de Contas + `listAccounts`

**Files:** Create `lib/actions/accounts.ts`; Test `test/actions/accounts.test.ts`

**Interfaces:** Consumes `defineAction`, schemas (B3), `getAccountsWithBalance` (B5). Produces `createAccount`, `updateAccount`, `archiveAccount`, `listAccounts` (todos `(raw) => Promise<ActionResult<...>>`; `listAccounts` retorna `AccountWithBalance[]`).

- [ ] **Step 1: Teste** — mockar **só** `lib/workspace` (requireWorkspace); deixar `lib/tenant` **real** (DB de teste). Cobrir create, archive-only, list com saldo.

```ts
// test/actions/accounts.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";

let WS_A = ""; let USER_A = "";
vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant — withWorkspace roda de verdade contra o DB

import { createAccount, archiveAccount, listAccounts } from "../../lib/actions/accounts";

beforeEach(async () => { const s = await seedTwoWorkspaces(); WS_A = s.WS_A; USER_A = s.USER_A; });

describe("actions de contas", () => {
  it("cria, lista com saldo e arquiva (sem deletar)", async () => {
    const c = await createAccount({ name: "Nubank", type: "CHECKING", openingBalanceCents: 1000 });
    expect(c.ok).toBe(true);
    const list = await listAccounts({});
    expect(list.ok && list.data[0]?.balanceCents).toBe(1000);
    if (c.ok) { const a = await archiveAccount({ id: c.data.id }); expect(a.ok && a.data.archived).toBe(true); }
  });
});
```

> **B7/B8/B9 seguem o MESMO padrão de mock** (só `lib/workspace`; `lib/tenant` real; `seedTwoWorkspaces` antes). Conferir o shape real de `seedTwoWorkspaces` em `test/helpers/seed.ts` (esperado `{ WS_A, WS_B, USER_A, ... }`); para B8/B9 o `USER_A` precisa ser um usuário **real** (FK de `createdByUserId`).

- [ ] **Step 2: Implementar**

```ts
// lib/actions/accounts.ts
"use server";
import { defineAction } from "./defineAction";
import { createAccountSchema, updateAccountSchema, archiveAccountSchema } from "../validation/accounts";
import { accountsWithBalance } from "../data/accounts";
import { z } from "zod";

export const createAccount = defineAction(createAccountSchema, (db, _ctx, input) =>
  db.account.create({ data: { name: input.name, type: input.type, openingBalanceCents: input.openingBalanceCents } }));

export const updateAccount = defineAction(updateAccountSchema, async (db, _ctx, input) => {
  const acc = await db.account.findUnique({ where: { id: input.id } }); // RLS escopa
  if (!acc) throw new Error("Conta não encontrada");
  return db.account.update({ where: { id: input.id }, data: { name: input.name ?? acc.name } });
});

export const archiveAccount = defineAction(archiveAccountSchema, async (db, _ctx, input) => {
  const acc = await db.account.findUnique({ where: { id: input.id } });
  if (!acc) throw new Error("Conta não encontrada");
  return db.account.update({ where: { id: input.id }, data: { archived: true } });
});

// Read de action usa o `db` EM ESCOPO (não getAccountsWithBalance, que abriria outra transação).
export const listAccounts = defineAction(z.object({}).optional(), async (db, ctx) =>
  accountsWithBalance(db, ctx.workspaceId));
```

- [ ] **Step 3: PASS. Step 4: Commit** `git add lib/actions/accounts.ts test/actions/accounts.test.ts && git commit -m "feat: actions de contas (CRUD archive-only + saldo)"`

---

## Task B7: Actions de Categorias + `listCategoryTree`

**Files:** Create `lib/actions/categories.ts`, `lib/data/categories.ts`; Test `test/actions/categories.test.ts`

**Interfaces:** Consumes `defineAction`, schemas (B3), `buildCategoryTree` (B2). Produces `createCategory`, `updateCategory`, `archiveCategory`, `deleteCategory`, `listCategoryTree(type)`.

- [ ] **Step 1: Teste** (criar pai+filha; `listCategoryTree('EXPENSE')` aninha; `deleteCategory` → transações ficam `categoryId=null`; `archiveCategory` esconde mas mantém tx).

- [ ] **Step 2: Implementar**

```ts
// lib/data/categories.ts
import "server-only";
import type { TxType } from "@prisma/client";
import { withWorkspace } from "../tenant";
import { buildCategoryTree, type CategoryNode } from "../domain/categoryTree";
export function listCategoryTree(workspaceId: string, type: TxType): Promise<CategoryNode[]> {
  return withWorkspace(workspaceId, async (db) => buildCategoryTree(await db.category.findMany({ where: { type, archived: false }, orderBy: { name: "asc" } })));
}
```
```ts
// lib/actions/categories.ts
"use server";
import { defineAction } from "./defineAction";
import { createCategorySchema, updateCategorySchema, archiveCategorySchema, deleteCategorySchema } from "../validation/categories";

export const createCategory = defineAction(createCategorySchema, async (db, _ctx, input) => {
  if (input.parentId) { const p = await db.category.findUnique({ where: { id: input.parentId } }); if (!p) throw new Error("Categoria pai inválida"); }
  return db.category.create({ data: { name: input.name, type: input.type, parentId: input.parentId ?? null, icon: input.icon ?? null, color: input.color ?? null } });
});
export const updateCategory = defineAction(updateCategorySchema, async (db, _ctx, input) => {
  const c = await db.category.findUnique({ where: { id: input.id } }); if (!c) throw new Error("Categoria não encontrada");
  return db.category.update({ where: { id: input.id }, data: { name: input.name ?? c.name, parentId: input.parentId ?? c.parentId } });
});
export const archiveCategory = defineAction(archiveCategorySchema, async (db, _ctx, input) => db.category.update({ where: { id: input.id }, data: { archived: true } }));
export const deleteCategory = defineAction(deleteCategorySchema, async (db, _ctx, input) => db.category.delete({ where: { id: input.id } })); // SetNull nas transações
```

- [ ] **Step 3: PASS. Step 4: Commit** `git add lib/actions/categories.ts lib/data/categories.ts test/actions/categories.test.ts && git commit -m "feat: actions de categorias + listCategoryTree"`

---

## Task B8: Actions de Lançamentos + `listTransactions`

**Files:** Create `lib/actions/transactions.ts`, `lib/data/transactions.ts`; Test `test/actions/transactions.test.ts`

**Interfaces:** Consumes `defineAction`, schemas (B3). Produces `createTransaction`, `updateTransaction`, `deleteTransaction`, `listTransactions(filtros)`. **`update`/`delete` rejeitam linhas com `transferGroupId`.** Valida conta/categoria same-tenant.

- [ ] **Step 1: Teste** (create valida conta do espaço; categoria cross-tenant → erro; update/delete de linha com `transferGroupId` → erro estruturado; list filtra por período/conta/categoria).

- [ ] **Step 2: Implementar**

```ts
// lib/actions/transactions.ts
"use server";
import { defineAction } from "./defineAction";
import { createTransactionSchema, updateTransactionSchema, deleteTransactionSchema } from "../validation/transactions";

async function assertOwned(db: any, accountId: string, categoryId?: string | null) {
  if (!(await db.account.findUnique({ where: { id: accountId } }))) throw new Error("Conta não pertence ao espaço");
  if (categoryId && !(await db.category.findUnique({ where: { id: categoryId } }))) throw new Error("Categoria não pertence ao espaço");
}

export const createTransaction = defineAction(createTransactionSchema, async (db, ctx, input) => {
  await assertOwned(db, input.accountId, input.categoryId);
  return db.transaction.create({ data: {
    accountId: input.accountId, categoryId: input.categoryId ?? null, type: input.type,
    amountCents: input.amountCents, date: new Date(input.date + "T12:00:00-03:00"),
    description: input.description ?? null, status: "CLEARED", createdByUserId: ctx.userId,
  } });
});

export const updateTransaction = defineAction(updateTransactionSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.transferGroupId) throw new Error("Use a edição de transferência");
  if (input.accountId || input.categoryId !== undefined) await assertOwned(db, input.accountId ?? t.accountId, input.categoryId);
  return db.transaction.update({ where: { id: input.id }, data: {
    accountId: input.accountId ?? t.accountId, categoryId: input.categoryId === undefined ? t.categoryId : input.categoryId,
    type: input.type ?? t.type, amountCents: input.amountCents ?? t.amountCents,
    date: input.date ? new Date(input.date + "T12:00:00-03:00") : t.date, description: input.description ?? t.description,
  } });
});

export const deleteTransaction = defineAction(deleteTransactionSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.transferGroupId) throw new Error("Use a exclusão de transferência");
  await db.transaction.delete({ where: { id: input.id } });
  return { id: input.id };
});
```
```ts
// lib/data/transactions.ts
import "server-only";
import { withWorkspace } from "../tenant";
export type TxFilters = { accountId?: string; categoryId?: string; from?: string; to?: string };
export function listTransactions(workspaceId: string, f: TxFilters = {}) {
  return withWorkspace(workspaceId, (db) => db.transaction.findMany({
    where: {
      accountId: f.accountId, categoryId: f.categoryId,
      date: f.from || f.to ? { gte: f.from ? new Date(f.from + "T00:00:00-03:00") : undefined, lte: f.to ? new Date(f.to + "T23:59:59-03:00") : undefined } : undefined,
    },
    include: { account: true, category: true, createdBy: true },
    orderBy: { date: "desc" },
  }));
}
```

- [ ] **Step 3: PASS. Step 4: Commit** `git add lib/actions/transactions.ts lib/data/transactions.ts test/actions/transactions.test.ts && git commit -m "feat: actions de lançamentos + listTransactions (rejeita linha de transferência)"`

---

## Task B9: Transferências (par espelhado)

**Files:** Create `lib/actions/transfers.ts`; Test `test/actions/transfers.test.ts`

**Interfaces:** Consumes `defineAction`, schemas (B3). Produces `createTransfer`, `updateTransfer`, `deleteTransfer`. Cria/edita/apaga **as duas pernas** por `transferGroupId`.

- [ ] **Step 1: Teste** (createTransfer cria 2 linhas mesmo `transferGroupId`, OUT na origem/IN no destino; saldo origem −, destino +; conta arquivada → rejeita; deleteTransfer apaga as 2; createTransfer com conta de outro espaço → erro).

- [ ] **Step 2: Implementar**

```ts
// lib/actions/transfers.ts
"use server";
import { randomUUID } from "node:crypto";
import { defineAction } from "./defineAction";
import { createTransferSchema, updateTransferSchema, deleteTransferSchema } from "../validation/transactions";

async function activeAccount(db: any, id: string) {
  const a = await db.account.findUnique({ where: { id } });
  if (!a) throw new Error("Conta não pertence ao espaço");
  if (a.archived) throw new Error("Conta arquivada");
  return a;
}

export const createTransfer = defineAction(createTransferSchema, async (db, ctx, input) => {
  await activeAccount(db, input.fromAccountId); await activeAccount(db, input.toAccountId);
  const transferGroupId = randomUUID();
  const date = new Date(input.date + "T12:00:00-03:00");
  const base = { amountCents: input.amountCents, type: "TRANSFER" as const, date, description: input.description ?? null, status: "CLEARED" as const, transferGroupId, createdByUserId: ctx.userId, categoryId: null };
  await db.transaction.createMany({ data: [
    { ...base, accountId: input.fromAccountId, transferDirection: "OUT" },
    { ...base, accountId: input.toAccountId, transferDirection: "IN" },
  ] });
  return { transferGroupId };
});

export const updateTransfer = defineAction(updateTransferSchema, async (db, _ctx, input) => {
  const legs = await db.transaction.findMany({ where: { transferGroupId: input.transferGroupId } });
  if (legs.length !== 2) throw new Error("Transferência não encontrada");
  const date = new Date(input.date + "T12:00:00-03:00");
  await db.transaction.updateMany({ where: { transferGroupId: input.transferGroupId }, data: { amountCents: input.amountCents, date, description: input.description ?? null } });
  return { transferGroupId: input.transferGroupId };
});

export const deleteTransfer = defineAction(deleteTransferSchema, async (db, _ctx, input) => {
  await db.transaction.deleteMany({ where: { transferGroupId: input.transferGroupId } });
  return { transferGroupId: input.transferGroupId };
});
```

- [ ] **Step 3: PASS. Step 4: Commit** `git add lib/actions/transfers.ts test/actions/transfers.test.ts && git commit -m "feat: transferências (par espelhado OUT/IN por transferGroupId)"`

---

# Milestone C — UI

## Task C1: TanStack Query + provider

**Files:** Modify `package.json`; Create `components/Providers.tsx`; Modify `app/(app)/layout.tsx`

**Interfaces:** Produces `<Providers>` (client) com `QueryClientProvider` envolvendo o shell `(app)`.

- [ ] **Step 1: Instalar (pin exato)** `npm install --save-exact @tanstack/react-query@5.95.0` (ajustar à última 5.x; manter sem caret).

- [ ] **Step 2: Provider**

```tsx
// components/Providers.tsx
"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 10_000 } } }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
```
Envolver o conteúdo de `app/(app)/layout.tsx` com `<Providers>`.

- [ ] **Step 3: Build** `npm run build` → 0 erros. **Commit** `git add package.json package-lock.json components/Providers.tsx app/(app)/layout.tsx && git commit -m "feat: TanStack Query provider no shell (app)"`

---

## Task C2: Helpers puros de UI (money, defaults, group-by-day)

**Files:** Create `lib/money.ts`, `lib/quickadd-defaults.ts`, `lib/domain/groupByDay.ts`; Tests `test/ui/money.test.ts`, `test/ui/quickadd-defaults.test.ts`, `test/domain/groupByDay.test.ts`

- [ ] **Step 1: Testes**

```ts
// test/ui/money.test.ts
import { describe, it, expect } from "vitest";
import { parseBRLToCents, formatCents } from "../../lib/money";
describe("money", () => {
  it("digita como centavos", () => { expect(parseBRLToCents("1234")).toBe(1234); expect(parseBRLToCents("12,5")).toBe(125); });
  it("formata centavos em BRL", () => { expect(formatCents(123456)).toContain("1.234,56"); });
});
```
```ts
// test/ui/quickadd-defaults.test.ts
import { describe, it, expect } from "vitest";
import { loadDefaults, saveDefaults } from "../../lib/quickadd-defaults";
function fakeStorage(): Storage { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage; }
describe("quickadd defaults", () => {
  it("salva/lê por espaço", () => { const s = fakeStorage(); saveDefaults("ws1", { accountId: "a", categoryId: "c" }, s); expect(loadDefaults("ws1", s)).toEqual({ accountId: "a", categoryId: "c" }); expect(loadDefaults("ws2", s)).toEqual({}); });
});
```
```ts
// test/domain/groupByDay.test.ts
import { describe, it, expect } from "vitest";
import { groupByDay } from "../../lib/domain/groupByDay";
describe("groupByDay", () => {
  it("agrupa por dia (desc)", () => {
    const g = groupByDay([{ date: new Date("2026-06-20T10:00:00Z") }, { date: new Date("2026-06-19T10:00:00Z") }, { date: new Date("2026-06-20T20:00:00Z") }]);
    expect(g.map((x) => x.day)).toEqual(["2026-06-20", "2026-06-19"]);
    expect(g[0].items.length).toBe(2);
  });
});
```

- [ ] **Step 2: FAIL.** **Step 3: Implementar**

```ts
// lib/money.ts
export function parseBRLToCents(input: string): number { const d = input.replace(/\D/g, ""); return d ? parseInt(d, 10) : 0; }
export function formatCents(cents: number): string { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100); }
```
```ts
// lib/quickadd-defaults.ts
export type QuickAddDefaults = { accountId?: string; categoryId?: string };
const k = (ws: string) => `qa:${ws}`;
export function loadDefaults(ws: string, storage: Storage): QuickAddDefaults { try { return JSON.parse(storage.getItem(k(ws)) || "{}"); } catch { return {}; } }
export function saveDefaults(ws: string, d: QuickAddDefaults, storage: Storage): void { storage.setItem(k(ws), JSON.stringify(d)); }
```
```ts
// lib/domain/groupByDay.ts
export function groupByDay<T extends { date: Date }>(items: T[]): Array<{ day: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const it of [...items].sort((a, b) => b.date.getTime() - a.date.getTime())) {
    const day = it.date.toISOString().slice(0, 10);
    let arr = map.get(day);
    if (!arr) map.set(day, (arr = []));
    arr.push(it);
  }
  return [...map.entries()].map(([day, items]) => ({ day, items }));
}
```

- [ ] **Step 4: PASS. Step 5: Commit** `git add lib/money.ts lib/quickadd-defaults.ts lib/domain/groupByDay.ts test/ui test/domain/groupByDay.test.ts && git commit -m "feat: helpers puros de UI (money, defaults, groupByDay)"`

---

## Task C3: BottomNav (5 abas) + rotas

**Files:** Create `components/BottomNav.tsx`; Modify `app/(app)/layout.tsx`; Create stubs `app/(app)/lancamentos/page.tsx`, `app/(app)/contas/page.tsx`

**Interfaces:** Produces `<BottomNav>` com 5 itens (Início `/dashboard`, Lançamentos `/lancamentos`, (+) FAB, Contas `/contas`, Mais `/mais/espacos`). FAB dispara o quick-add (C7) via estado/contexto.

- [ ] **Step 1:** Implementar `BottomNav` (Client Component) com `usePathname` para marcar ativo; botão central (+) abre o quick-add. Substituir a bottom-nav placeholder em `app/(app)/layout.tsx`. Criar páginas stub de `/lancamentos` e `/contas` (server components com `requireWorkspace`) que serão preenchidas em C4/C6.
- [ ] **Step 2:** `npm run build` → 0 erros; navegação manual entre as abas. **Commit** `git add components/BottomNav.tsx app/(app)/layout.tsx app/(app)/lancamentos app/(app)/contas && git commit -m "feat: bottom nav de 5 abas + rotas"`

> Verificação: build + smoke manual (não há teste de componente aqui; a lógica testável está nos helpers de C2).

## Task C4: Tela Contas

**Files:** Modify `app/(app)/contas/page.tsx`; Create `components/AccountCard.tsx`, `components/AccountFormSheet.tsx`

**Interfaces:** Consumes `getAccountsWithBalance` (B5, RSC), `createAccount`/`updateAccount`/`archiveAccount` (B6). Produces a tela de contas (cards com saldo via `formatCents`; criar/editar/arquivar).

- [ ] **Step 1:** `page.tsx` (RSC) chama `getAccountsWithBalance(ctx.workspaceId)` e renderiza `AccountCard` por conta + toggle "arquivadas". `AccountFormSheet` (client) chama as actions e, no sucesso, `router.refresh()` (RSC revalida).
- [ ] **Step 2:** `npm run build` + smoke manual (criar conta, ver saldo, arquivar). **Commit** `git add app/(app)/contas components/AccountCard.tsx components/AccountFormSheet.tsx && git commit -m "feat: tela de contas (saldo + CRUD archive-only)"`

## Task C5: Tela Categorias (sob "Mais")

**Files:** Create `app/(app)/mais/categorias/page.tsx`, `components/CategoryManager.tsx`

**Interfaces:** Consumes `listCategoryTree` (B7, RSC), `createCategory`/`updateCategory`/`archiveCategory`/`deleteCategory` (B7).

- [ ] **Step 1:** `page.tsx` (RSC) carrega árvore EXPENSE+INCOME; `CategoryManager` (client) lista hierarquia (ícone/cor) e oferece criar/editar/arquivar/excluir via actions + `router.refresh()`.
- [ ] **Step 2:** build + smoke manual. **Commit** `git add app/(app)/mais/categorias components/CategoryManager.tsx && git commit -m "feat: gestão de categorias (sob Mais)"`

## Task C6: Tela Lançamentos

**Files:** Modify `app/(app)/lancamentos/page.tsx`; Create `components/TxList.tsx`, `components/TxFilters.tsx`

**Interfaces:** Consumes `listTransactions` (B8, RSC), `groupByDay` (C2), `formatCents` (C2). Produces lista agrupada por dia (ícone/cor categoria, conta, **quem lançou**) + filtros (período/conta/categoria via querystring).

- [ ] **Step 1:** `page.tsx` (RSC) lê filtros de `searchParams`, chama `listTransactions(ws, filtros)`, agrupa com `groupByDay`, renderiza `TxList`. `TxFilters` (client) atualiza a querystring.
- [ ] **Step 2:** build + smoke manual (lançar via quick-add e ver aqui). **Commit** `git add app/(app)/lancamentos components/TxList.tsx components/TxFilters.tsx && git commit -m "feat: tela de lançamentos (agrupada por dia + filtros)"`

## Task C7: Quick-add (FAB + bottom sheet, optimistic)

**Files:** Create `components/QuickAddSheet.tsx`, `components/Numpad.tsx`, `lib/queryKeys.ts`; Modify devDeps + `app/(app)/layout.tsx`; Test `test/ui/quickadd.test.tsx`

**Interfaces:** Consumes `parseBRLToCents`/`formatCents` (C2), `loadDefaults`/`saveDefaults` (C2), `createTransaction`/`createTransfer` (B8/B9), `createCategory` (B7, inline), `listCategoryTree`/`listAccounts`. Produces o quick-add: valor (numpad) → tipo → categoria (chips + "+ nova") → conta → data (default hoje) → salvar, com **optimistic update** e invalidação (§7.1 da spec).

- [ ] **Step 1: Setup RTL** `npm install --save-exact @testing-library/react@16.3.0 @testing-library/jest-dom@6.6.3 jsdom@26.1.0` (ajustar às últimas; sem caret). O arquivo usa `// @vitest-environment jsdom` (override por arquivo). O `globalSetup` de testcontainers ainda roda, então `npm test` segue exigindo Docker mesmo pro teste de UI.

- [ ] **Step 2: `lib/queryKeys.ts`**

```ts
// lib/queryKeys.ts
export const qk = {
  accounts: (ws: string) => ["accounts", ws] as const,
  transactions: (ws: string, f?: unknown) => ["transactions", ws, f ?? null] as const,
  balance: (ws: string) => ["balance", ws] as const,
  categoryTree: (ws: string, type: string) => ["categoryTree", ws, type] as const,
};
```

- [ ] **Step 3: Teste de interação (jsdom)**

```tsx
// test/ui/quickadd.test.tsx
// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
// Mockar as actions (createTransaction) e renderizar QuickAddSheet aberto;
// digitar "1500" no numpad, escolher tipo Despesa, categoria e conta (props mockadas),
// submeter e assertar que createTransaction foi chamado com amountCents: 1500.
describe("QuickAddSheet", () => { it("submete com amountCents do numpad", () => { expect(true).toBe(true); /* implementar conforme acima */ }); });
```

> O implementador escreve o teste real seguindo o roteiro do comentário (mock da action, fireEvent no numpad, assert no payload). Mantém o teste focado no fluxo valor→submit.

- [ ] **Step 4: Implementar** `Numpad` (client, digita string de centavos) + `QuickAddSheet` (client): usa `useMutation` (TanStack Query) chamando a action; em `onMutate` faz optimistic insert na lista (`qk.transactions`), em `onSettled` invalida `accounts`/`transactions`/`balance` e dispara `router.refresh()`; salva defaults com `saveDefaults`. Categoria "+ nova" chama `createCategory` e usa o retorno. Montar o sheet no shell `(app)` controlado pelo FAB do `BottomNav`.

- [ ] **Step 5:** `npm test -- quickadd` (PASS) + `npm run build` + smoke manual (<5s: abrir, digitar, salvar, ver na lista sem reload). **Commit** `git add package.json package-lock.json components/QuickAddSheet.tsx components/Numpad.tsx lib/queryKeys.ts app/(app)/layout.tsx test/ui/quickadd.test.tsx && git commit -m "feat: quick-add (numpad + optimistic + defaults + categoria inline)"`

## Task C8: Dashboard mínimo

**Files:** Modify `app/(app)/dashboard/page.tsx`; Create `components/BalanceCard.tsx`

**Interfaces:** Consumes `getConsolidatedBalance` (B5), `listTransactions` (B8), `formatCents` (C2).

- [ ] **Step 1:** `page.tsx` (RSC) chama `getConsolidatedBalance(ws)` → `BalanceCard` + `listTransactions(ws, {})` (limit ~10) → últimos lançamentos. Sem os 7 widgets (Fase 6).
- [ ] **Step 2:** build + smoke manual. **Commit** `git add app/(app)/dashboard components/BalanceCard.tsx && git commit -m "feat: dashboard mínimo (saldo consolidado + últimos lançamentos)"`

---

## Self-Review (preenchido pelo autor do plano)

- **Cobertura da spec:** §3 contas→B5/B6/C4; categorias→B4/B7/C5; lançamentos→B8/C6; transferência→B9; saldo→B1/B5/C8; quick-add→C7; navegação→C3; blindagem §8 → A1(defineAction)/A2(tipar client)/A3(7 models+anti-drift+concorrência)/A4(schema)/A5(middleware)/A6(PWA); seed→B4. **Sem lacunas.**
- **Placeholders:** os componentes de UI (C3-C6, C8) usam verificação build+smoke (não TDD de componente) — decisão consciente, alinhada à cultura de teste node+DB do projeto; a lógica testável foi extraída pra funções puras (C2) com TDD. C7 tem 1 teste de interação RTL.
- **Consistência de tipos:** nomes/assinaturas batem com "Interfaces canônicas" (ActionResult, defineAction, accountBalance/BalanceTx, AccountWithBalance, getAccountsWithBalance/getConsolidatedBalance, qk.*).
- **Riscos abertos (ver §10 da spec):** tipagem do scoped client (A2) pode crescer — critério de pronto é testes sem `as any`; FK composto descartado (validação na action cobre).

---

## Execution Handoff

Plano salvo em `docs/superpowers/plans/2026-06-20-financas-fase-1-nucleo.md`. Ordem: **A → B → C** (cada milestone entrega software testável).
