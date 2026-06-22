# Fase 4 — Orçamento por categoria — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Definir orçamento mensal por categoria de despesa e acompanhar orçado vs realizado (mês corrente) + projeção (histórico "categoria no tempo" e "ritmo do mês — vai estourar").

**Architecture:** Espelha o padrão travado das Fases 1–3: domínio puro (`lib/domain/*`) → núcleo `*With(db, ws)` (recebe `db` escopado, não abre transação) → action via `defineAction` (zod → `withWorkspace`+RLS → `ActionResult`) → `lib/data/*` (`server-only`, wrapper abre `withWorkspace` só p/ RSC) → UI. **Sem migration**: o schema já tem `Category.monthlyBudgetCents Int?` e `BudgetOverride` (este último fica deferido). Orçado = `monthlyBudgetCents ?? 0`; realizado/projetado lidos das transações por competência via SQL agregado.

**Tech Stack:** Next.js 15.5.19 (App Router, Server Actions), React 19.2.7, Prisma 6.19.3, Postgres 16 (RLS FORCE), Tailwind v4, TanStack Query 5, Recharts 3, Vitest 3 + `@testcontainers/postgresql`, zod 4.4.3.

## Global Constraints

- **Dinheiro sempre em centavos inteiros (`Int`).** Nunca float no domínio/actions. Conversão reais↔centavos só na borda da UI (`reaisToCents`/`centsToReais`/`formatCents`).
- **Datas a meio-dia SP**; mês = `"YYYY-MM"`; mês corrente = `todayInSP().slice(0,7)`; comparação de mês é lexicográfica. Agregação por competência via `to_char(t.date,'YYYY-MM')`.
- **`$queryRaw` fura a tenant extension** → todo SQL bruto leva `workspaceId` **explícito** no `WHERE`. Cast `(db as unknown as PrismaClient)`, **nunca** `any`.
- **ESLint `no-explicit-any` é ERRO no build.** Proibido `any`. Use casts tipados como o código existente.
- **Gate de toda task de código: `npm test` + `npm run build` + `npx tsc --noEmit`** (os três). O esbuild do Vitest stripa tipos sem checar — `npm test` sozinho não pega erro de tipo nem `any`.
- **Só categorias `type = EXPENSE`** recebem orçamento. Projeção é **determinística** (realizado CLEARED + PENDING do mês), nunca extrapolação por ritmo.
- **Multi-tenant:** by-id ops (`findUnique`/`update`) dependem da RLS dentro de `withWorkspace`. Nunca passar `workspaceId` manualmente. Mutations via `defineAction` (não abrir `withWorkspace` dentro de action).
- **Versões pinadas exatas** (sem caret). Não adicionar dependências.
- **Testes de action/data** mockam SÓ `../../lib/workspace` (`requireWorkspace`); nunca `lib/tenant`; seed via `seedTwoWorkspaces()` → `{ WS_A, WS_B, USER_A }`. Testes de UI usam `// @vitest-environment jsdom` + `@testing-library/jest-dom/vitest` + `afterEach(cleanup)` (RTL não auto-limpa: vitest sem globals).

**Comando de teste único:** `npm test -- <caminho>` (o testcontainer Postgres sobe sempre via `test/global-setup.ts`, mesmo p/ teste de domínio).

---

## Task 1: `lib/domain/budget.ts` — resumo de uma linha de orçamento

**Files:**
- Create: `lib/domain/budget.ts`
- Test: `test/domain/budget.test.ts`

**Interfaces:**
- Produces:
  - `type BudgetStatus = "none" | "ok" | "warn" | "over"`
  - `summarizeBudgetRow(input: { orcadoCents: number; realizadoCents: number; projetadoCents: number }): { pct: number; projetadoPct: number; restanteCents: number; status: BudgetStatus }`

- [ ] **Step 1: Escrever o teste que falha**

Create `test/domain/budget.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { summarizeBudgetRow } from "../../lib/domain/budget";

describe("summarizeBudgetRow", () => {
  it("sem orçamento (orçado=0) → status none, tudo zero", () => {
    expect(summarizeBudgetRow({ orcadoCents: 0, realizadoCents: 5000, projetadoCents: 5000 })).toEqual({
      pct: 0,
      projetadoPct: 0,
      restanteCents: 0,
      status: "none",
    });
  });
  it("dentro do orçamento → ok, pct e restante corretos", () => {
    expect(summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 3000, projetadoCents: 5000 })).toEqual({
      pct: 30,
      projetadoPct: 50,
      restanteCents: 7000,
      status: "ok",
    });
  });
  it("projeção alcança/ultrapassa o orçamento (mas ainda não estourou) → warn, projetadoPct clamp 100", () => {
    const r = summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 3000, projetadoCents: 12000 });
    expect(r.status).toBe("warn");
    expect(r.pct).toBe(30);
    expect(r.projetadoPct).toBe(100);
  });
  it("realizado já passou do orçamento → over, pct clamp 100, restante negativo", () => {
    const r = summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 13000, projetadoCents: 13000 });
    expect(r.status).toBe("over");
    expect(r.pct).toBe(100);
    expect(r.restanteCents).toBe(-3000);
  });
  it("exatamente no orçamento → warn (projetado >= orçado, não over)", () => {
    expect(summarizeBudgetRow({ orcadoCents: 10000, realizadoCents: 10000, projetadoCents: 10000 }).status).toBe("warn");
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/domain/budget.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `lib/domain/budget.ts`**

```ts
export type BudgetStatus = "none" | "ok" | "warn" | "over";

/**
 * Deriva os números de exibição de uma linha de orçamento (puro).
 * - orçado=0 → "none" (categoria sem orçamento; sem barra).
 * - over: realizado já passou do orçado. warn: projetado >= orçado (mas não over). ok: caso contrário.
 * - pct/projetadoPct: arredondados e limitados a [0,100] (a barra não passa de 100; o status comunica o estouro).
 */
export function summarizeBudgetRow(input: {
  orcadoCents: number;
  realizadoCents: number;
  projetadoCents: number;
}): { pct: number; projetadoPct: number; restanteCents: number; status: BudgetStatus } {
  const { orcadoCents, realizadoCents, projetadoCents } = input;
  if (orcadoCents <= 0) {
    return { pct: 0, projetadoPct: 0, restanteCents: 0, status: "none" };
  }
  const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const pct = clampPct((realizadoCents / orcadoCents) * 100);
  const projetadoPct = clampPct((projetadoCents / orcadoCents) * 100);
  const restanteCents = orcadoCents - realizadoCents;
  const status: BudgetStatus =
    realizadoCents > orcadoCents ? "over" : projetadoCents >= orcadoCents ? "warn" : "ok";
  return { pct, projetadoPct, restanteCents, status };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/domain/budget.test.ts`
Expected: PASS.

- [ ] **Step 5: Verificar tipos**

Run: `npx tsc --noEmit` — Expected: OK.

- [ ] **Step 6: Commit**

```bash
git add lib/domain/budget.ts test/domain/budget.test.ts
git commit -m "feat(fase4): domínio puro de orçamento (summarizeBudgetRow)"
```

---

## Task 2: `setCategoryBudget` (validação + action)

**Files:**
- Create: `lib/validation/budgets.ts`
- Create: `lib/actions/budgets.ts`
- Modify: `test/validation/schemas.test.ts` (adicionar describe)
- Test: `test/actions/budgets.test.ts` (criar)

**Interfaces:**
- Consumes: `defineAction` (`lib/actions/defineAction`).
- Produces:
  - `setCategoryBudgetSchema` (`{ categoryId: string; monthlyBudgetCents: number }`, int ≥ 0)
  - `setCategoryBudget(raw): ActionResult<Category>` — grava `Category.monthlyBudgetCents` (0 → `null`); rejeita categoria inexistente, não-EXPENSE, ou de outro espaço.

- [ ] **Step 1: Escrever o teste de validação (schema)**

Acrescentar ao final de `test/validation/schemas.test.ts` (manter o resto do arquivo intacto; adicionar o import junto aos outros imports do topo e o describe ao final):

```ts
import { setCategoryBudgetSchema } from "../../lib/validation/budgets";

describe("setCategoryBudgetSchema", () => {
  it("aceita 0 e positivo, rejeita negativo e não-inteiro", () => {
    expect(setCategoryBudgetSchema.safeParse({ categoryId: "c", monthlyBudgetCents: 0 }).success).toBe(true);
    expect(setCategoryBudgetSchema.safeParse({ categoryId: "c", monthlyBudgetCents: 50000 }).success).toBe(true);
    expect(setCategoryBudgetSchema.safeParse({ categoryId: "c", monthlyBudgetCents: -1 }).success).toBe(false);
    expect(setCategoryBudgetSchema.safeParse({ categoryId: "c", monthlyBudgetCents: 1.5 }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Escrever o teste de integração da action**

Create `test/actions/budgets.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { setCategoryBudget } from "../../lib/actions/budgets";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

describe("setCategoryBudget", () => {
  it("grava monthlyBudgetCents e 0 vira null", async () => {
    const cat = await withWorkspace(WS_A, (db) => db.category.create({ data: { name: "Mercado", type: "EXPENSE" } }));
    const res = await setCategoryBudget({ categoryId: cat.id, monthlyBudgetCents: 50000 });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.monthlyBudgetCents).toBe(50000);

    const res0 = await setCategoryBudget({ categoryId: cat.id, monthlyBudgetCents: 0 });
    expect(res0.ok).toBe(true);
    if (res0.ok) expect(res0.data.monthlyBudgetCents).toBeNull();
  });

  it("rejeita categoria de receita", async () => {
    const cat = await withWorkspace(WS_A, (db) => db.category.create({ data: { name: "Salário", type: "INCOME" } }));
    const res = await setCategoryBudget({ categoryId: cat.id, monthlyBudgetCents: 1000 });
    expect(res.ok).toBe(false);
  });

  it("rejeita categoria de outro espaço", async () => {
    const catB = await withWorkspace(WS_B, (db) => db.category.create({ data: { name: "X", type: "EXPENSE" } }));
    const res = await setCategoryBudget({ categoryId: catB.id, monthlyBudgetCents: 1000 });
    expect(res.ok).toBe(false);
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm test -- test/validation/schemas.test.ts test/actions/budgets.test.ts`
Expected: FAIL — módulos `lib/validation/budgets` / `lib/actions/budgets` não existem.

- [ ] **Step 4: Implementar `lib/validation/budgets.ts`**

```ts
import { z } from "zod";

export const setCategoryBudgetSchema = z.object({
  categoryId: z.string().min(1),
  monthlyBudgetCents: z.number().int().min(0), // 0 = remover orçamento
});
```

- [ ] **Step 5: Implementar `lib/actions/budgets.ts`**

```ts
"use server";
import { defineAction } from "./defineAction";
import { setCategoryBudgetSchema } from "../validation/budgets";

export const setCategoryBudget = defineAction(setCategoryBudgetSchema, async (db, _ctx, input) => {
  const cat = await db.category.findUnique({ where: { id: input.categoryId } }); // RLS escopa
  if (!cat) throw new Error("Categoria não encontrada");
  if (cat.type !== "EXPENSE") throw new Error("Só categorias de despesa têm orçamento");
  return db.category.update({
    where: { id: input.categoryId },
    data: { monthlyBudgetCents: input.monthlyBudgetCents === 0 ? null : input.monthlyBudgetCents },
  });
});
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npm test -- test/validation/schemas.test.ts test/actions/budgets.test.ts`
Expected: PASS.

- [ ] **Step 7: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 8: Commit**

```bash
git add lib/validation/budgets.ts lib/actions/budgets.ts test/validation/schemas.test.ts test/actions/budgets.test.ts
git commit -m "feat(fase4): setCategoryBudget (validação + action; 0 → null; só EXPENSE)"
```

---

## Task 3: `lib/data/budgets.ts` — `getBudgetOverview`

**Files:**
- Create: `lib/data/budgets.ts`
- Test: `test/data/budgets.test.ts`

**Interfaces:**
- Consumes: `withWorkspace`, `ScopedPrismaClient` (`lib/tenant`); `todayInSP` (`lib/validation/_shared`).
- Produces:
  - `type BudgetRow = { categoryId: string; name: string; icon: string | null; color: string | null; orcadoCents: number; realizadoCents: number; projetadoCents: number }`
  - `budgetOverviewWith(db, ws, month): Promise<BudgetRow[]>` (núcleo)
  - `getBudgetOverview(ws, month?=mêsAtual): Promise<BudgetRow[]>` (wrapper RSC)

- [ ] **Step 1: Escrever o teste que falha**

Create `test/data/budgets.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { noonSP } from "../../lib/domain/recurrence";
import { todayInSP } from "../../lib/validation/_shared";
import { getBudgetOverview } from "../../lib/data/budgets";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("getBudgetOverview", () => {
  it("orçado/realizado/projetado por categoria (PENDING entra no projetado, não no realizado)", async () => {
    const month = todayInSP().slice(0, 7);
    const [y, m] = month.split("-").map(Number);

    const { mercado } = await withWorkspace(WS_A, async (db) => {
      const acc = await db.account.create({ data: { name: "Corrente", type: "CHECKING", openingBalanceCents: 0 } });
      const mercado = await db.category.create({ data: { name: "Mercado", type: "EXPENSE", monthlyBudgetCents: 80000 } });
      // realizado: 30000 CLEARED este mês
      await db.transaction.create({ data: { accountId: acc.id, categoryId: mercado.id, type: "EXPENSE", amountCents: 30000, date: noonSP(y, m, 10), status: "CLEARED" } });
      // pendente: 20000 PENDING este mês (entra só no projetado)
      await db.transaction.create({ data: { accountId: acc.id, categoryId: mercado.id, type: "EXPENSE", amountCents: 20000, date: noonSP(y, m, 15), status: "PENDING" } });
      // categoria de despesa SEM gasto e SEM orçamento (deve aparecer mesmo assim)
      await db.category.create({ data: { name: "Lazer", type: "EXPENSE" } });
      return { mercado };
    });

    const rows = await getBudgetOverview(WS_A, month);
    const merc = rows.find((r) => r.categoryId === mercado.id);
    expect(merc).toBeTruthy();
    expect(merc!.orcadoCents).toBe(80000);
    expect(merc!.realizadoCents).toBe(30000);
    expect(merc!.projetadoCents).toBe(50000);

    // categoria sem gasto/sem orçamento aparece (base da query é Category, não Transaction)
    expect(rows.some((r) => r.name === "Lazer" && r.orcadoCents === 0 && r.realizadoCents === 0)).toBe(true);
    // categoria de receita NÃO aparece
    await withWorkspace(WS_A, (db) => db.category.create({ data: { name: "Salário", type: "INCOME" } }));
    const rows2 = await getBudgetOverview(WS_A, month);
    expect(rows2.some((r) => r.name === "Salário")).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/data/budgets.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `lib/data/budgets.ts`**

```ts
import "server-only";
import type { PrismaClient } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";

export type BudgetRow = {
  categoryId: string;
  name: string;
  icon: string | null;
  color: string | null;
  orcadoCents: number;
  realizadoCents: number;
  projetadoCents: number;
};

/**
 * NÚCLEO: uma linha por categoria de despesa NÃO-arquivada (mesmo sem gasto e sem orçamento).
 * Base da query é "Category" (não "Transaction") — senão categorias sem gasto sumiriam.
 * O filtro de mês/tipo fica no ON do LEFT JOIN (no WHERE droparia categorias sem tx no mês).
 * $queryRaw → workspaceId explícito.
 */
export async function budgetOverviewWith(db: ScopedPrismaClient, workspaceId: string, month: string): Promise<BudgetRow[]> {
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT c.id AS "categoryId", c.name AS "name", c.icon AS "icon", c.color AS "color",
           COALESCE(c."monthlyBudgetCents", 0)::int AS "orcadoCents",
           COALESCE(SUM(CASE WHEN t.status = 'CLEARED' THEN t."amountCents" ELSE 0 END), 0)::int AS "realizadoCents",
           COALESCE(SUM(CASE WHEN t.status IN ('CLEARED','PENDING') THEN t."amountCents" ELSE 0 END), 0)::int AS "projetadoCents"
    FROM "Category" c
    LEFT JOIN "Transaction" t
      ON t."categoryId" = c.id AND t."workspaceId" = c."workspaceId"
      AND t.type = 'EXPENSE' AND to_char(t.date, 'YYYY-MM') = ${month}
    WHERE c."workspaceId" = ${workspaceId} AND c.type = 'EXPENSE' AND c.archived = false
    GROUP BY c.id, c.name, c.icon, c.color, c."monthlyBudgetCents"
    ORDER BY "realizadoCents" DESC, c.name ASC
  ` ) as BudgetRow[];
  return rows.map((r) => ({
    ...r,
    orcadoCents: Number(r.orcadoCents),
    realizadoCents: Number(r.realizadoCents),
    projetadoCents: Number(r.projetadoCents),
  }));
}

/** WRAPPER RSC: visão de orçamento do mês (default = mês corrente). */
export async function getBudgetOverview(workspaceId: string, month: string = todayInSP().slice(0, 7)): Promise<BudgetRow[]> {
  return withWorkspace(workspaceId, (db) => budgetOverviewWith(db, workspaceId, month));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/data/budgets.test.ts`
Expected: PASS.

- [ ] **Step 5: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 6: Commit**

```bash
git add lib/data/budgets.ts test/data/budgets.test.ts
git commit -m "feat(fase4): getBudgetOverview (orçado/realizado/projetado por categoria)"
```

---

## Task 4: `getCategoryMonthlySpend` (histórico) + isolamento

**Files:**
- Modify: `lib/data/budgets.ts` (adicionar fn + tipo)
- Modify: `test/data/budgets.test.ts` (adicionar describe)

**Interfaces:**
- Consumes: `addMonths`, `noonSP` (`lib/domain/recurrence`); `todayInSP`.
- Produces:
  - `type CategoryMonthPoint = { categoryId: string; name: string; month: string; totalCents: number }`
  - `getCategoryMonthlySpend(ws, months=6): Promise<CategoryMonthPoint[]>` (realizado EXPENSE/CLEARED por categoria/mês, últimos `months` meses)

- [ ] **Step 1: Escrever o teste que falha**

Acrescentar ao `test/data/budgets.test.ts` (adicionar os imports `addMonths` e `WS_B`/`seedTwoWorkspaces` já presentes; adicionar este describe):

```ts
import { addMonths } from "../../lib/domain/recurrence";
import { WS_B } from "../helpers/seed";
import { getCategoryMonthlySpend } from "../../lib/data/budgets";

describe("getCategoryMonthlySpend", () => {
  it("agrega por categoria/mês na janela e isola por espaço", async () => {
    const month = todayInSP().slice(0, 7);
    const [y, m] = month.split("-").map(Number);
    const lastMonth = addMonths(noonSP(y, m, 10), -1);
    const old = addMonths(noonSP(y, m, 10), -7); // fora da janela de 6

    await withWorkspace(WS_A, async (db) => {
      const acc = await db.account.create({ data: { name: "C", type: "CHECKING", openingBalanceCents: 0 } });
      const cat = await db.category.create({ data: { name: "Mercado", type: "EXPENSE" } });
      await db.transaction.create({ data: { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 1000, date: noonSP(y, m, 10), status: "CLEARED" } });
      await db.transaction.create({ data: { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 2000, date: lastMonth, status: "CLEARED" } });
      await db.transaction.create({ data: { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 9999, date: old, status: "CLEARED" } });
    });

    const points = await getCategoryMonthlySpend(WS_A, 6);
    const months = points.map((p) => p.month);
    expect(months).toContain(month);
    expect(points.find((p) => p.month === month)!.totalCents).toBe(1000);
    expect(points.some((p) => p.totalCents === 9999)).toBe(false); // 7 meses atrás fora da janela

    // isolamento: gasto em WS_B não aparece p/ WS_A
    await withWorkspace(WS_B, async (db) => {
      const acc = await db.account.create({ data: { name: "Cb", type: "CHECKING", openingBalanceCents: 0 } });
      const cat = await db.category.create({ data: { name: "OutroB", type: "EXPENSE" } });
      await db.transaction.create({ data: { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 5000, date: noonSP(y, m, 10), status: "CLEARED" } });
    });
    const pointsA = await getCategoryMonthlySpend(WS_A, 6);
    expect(pointsA.some((p) => p.name === "OutroB")).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/data/budgets.test.ts`
Expected: FAIL — `getCategoryMonthlySpend` não existe.

- [ ] **Step 3: Implementar — adicionar a `lib/data/budgets.ts`**

Adicionar o import no topo (junto aos demais):

```ts
import { noonSP, addMonths } from "../domain/recurrence";
```

Adicionar ao final do arquivo:

```ts
export type CategoryMonthPoint = { categoryId: string; name: string; month: string; totalCents: number };

/** WRAPPER RSC: realizado (EXPENSE/CLEARED) por (categoria, mês) nos últimos `months` meses (inclui o atual). */
export async function getCategoryMonthlySpend(workspaceId: string, months = 6): Promise<CategoryMonthPoint[]> {
  return withWorkspace(workspaceId, async (db) => {
    const [y, m] = todayInSP().slice(0, 7).split("-").map(Number);
    const start = addMonths(noonSP(y, m, 1), -(months - 1));
    const startMonth = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`;
    const rows = (await (db as unknown as PrismaClient).$queryRaw`
      SELECT t."categoryId" AS "categoryId", c.name AS "name",
             to_char(t.date, 'YYYY-MM') AS "month",
             COALESCE(SUM(t."amountCents"), 0)::int AS "totalCents"
      FROM "Transaction" t
      JOIN "Category" c ON c.id = t."categoryId" AND c."workspaceId" = t."workspaceId"
      WHERE t."workspaceId" = ${workspaceId}
        AND t.type = 'EXPENSE' AND t.status = 'CLEARED' AND c.type = 'EXPENSE'
        AND to_char(t.date, 'YYYY-MM') >= ${startMonth}
      GROUP BY t."categoryId", c.name, to_char(t.date, 'YYYY-MM')
      ORDER BY "month" ASC
    ` ) as CategoryMonthPoint[];
    return rows.map((r) => ({ ...r, totalCents: Number(r.totalCents) }));
  });
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/data/budgets.test.ts`
Expected: PASS.

- [ ] **Step 5: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 6: Commit**

```bash
git add lib/data/budgets.ts test/data/budgets.test.ts
git commit -m "feat(fase4): getCategoryMonthlySpend (histórico por categoria + isolamento)"
```

---

## Task 5: Tela "Orçamento" (`/mais/orcamento`) + link no hub Mais

**Files:**
- Create: `app/(app)/mais/orcamento/page.tsx`
- Create: `components/BudgetManager.tsx`
- Modify: `app/(app)/mais/espacos/page.tsx` (link)
- Test: `test/ui/budgetManager.test.tsx`

**Interfaces:**
- Consumes: `getBudgetOverview` (Task 3), `BudgetRow` (Task 3); `summarizeBudgetRow` (Task 1); `setCategoryBudget` (Task 2); `formatCents`/`reaisToCents`/`centsToReais`; `generateDueOccurrences` (`lib/recurrence/generate`).
- Produces: rota RSC + `BudgetManager` (client) que edita orçamento por categoria e mostra barra orçado/realizado.

- [ ] **Step 1: Escrever o teste do `BudgetManager` que falha**

Create `test/ui/budgetManager.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/budgets", () => ({
  setCategoryBudget: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { BudgetManager } from "@/components/BudgetManager";

afterEach(() => cleanup());

const ROWS = [
  { categoryId: "c1", name: "Mercado", icon: null, color: null, orcadoCents: 0, realizadoCents: 3000, projetadoCents: 3000 },
];

describe("BudgetManager", () => {
  it("envia setCategoryBudget com os centavos do valor digitado em reais", async () => {
    const { setCategoryBudget } = await import("@/lib/actions/budgets");
    render(<BudgetManager rows={ROWS} />);
    fireEvent.change(screen.getByLabelText("Orçamento de Mercado"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(setCategoryBudget).toHaveBeenCalledWith({ categoryId: "c1", monthlyBudgetCents: 50000 });
    });
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/ui/budgetManager.test.tsx`
Expected: FAIL — `components/BudgetManager` não existe.

- [ ] **Step 3: Implementar `components/BudgetManager.tsx`**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BudgetRow } from "@/lib/data/budgets";
import { formatCents, reaisToCents, centsToReais } from "@/lib/money";
import { summarizeBudgetRow } from "@/lib/domain/budget";
import { setCategoryBudget } from "@/lib/actions/budgets";

export function BudgetManager({ rows }: { rows: BudgetRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  async function save(categoryId: string, currentOrcado: number) {
    const raw = drafts[categoryId];
    const cents = raw != null ? reaisToCents(raw) : currentOrcado;
    setBusyId(categoryId);
    setError(null);
    const res = await setCategoryBudget({ categoryId, monthlyBudgetCents: cents });
    setBusyId(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.refresh();
  }

  if (rows.length === 0) {
    return <p className="text-sm text-gray-500">Crie categorias de despesa para orçar.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {error && <li role="alert" className="text-xs text-red-600">{error}</li>}
      {rows.map((r) => {
        const s = summarizeBudgetRow(r);
        return (
          <li key={r.categoryId} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-gray-900">{r.icon ? `${r.icon} ` : ""}{r.name}</span>
              <span className="text-xs tabular-nums text-gray-500">
                {formatCents(r.realizadoCents)}{r.orcadoCents > 0 ? ` / ${formatCents(r.orcadoCents)}` : ""}
              </span>
            </div>
            {r.orcadoCents > 0 && (
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100">
                <div
                  className={`h-full ${s.status === "over" ? "bg-red-600" : s.status === "warn" ? "bg-amber-500" : "bg-emerald-500"}`}
                  style={{ width: `${s.pct}%` }}
                />
              </div>
            )}
            <div className="mt-3 flex items-center gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-500">R$</span>
                <input
                  inputMode="decimal"
                  aria-label={`Orçamento de ${r.name}`}
                  defaultValue={r.orcadoCents > 0 ? centsToReais(r.orcadoCents) : ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [r.categoryId]: e.target.value }))}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-gray-300 py-1.5 pl-8 pr-2 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => save(r.categoryId, r.orcadoCents)}
                disabled={busyId === r.categoryId}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busyId === r.categoryId ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/ui/budgetManager.test.tsx`
Expected: PASS.

- [ ] **Step 5: Implementar a rota `app/(app)/mais/orcamento/page.tsx`**

```tsx
import { requireWorkspace } from "@/lib/workspace";
import { generateDueOccurrences } from "@/lib/recurrence/generate";
import { getBudgetOverview } from "@/lib/data/budgets";
import { BudgetManager } from "@/components/BudgetManager";

export default async function OrcamentoPage() {
  const ctx = await requireWorkspace();
  await generateDueOccurrences(ctx.workspaceId); // materializa PENDING p/ refletir no projetado
  const rows = await getBudgetOverview(ctx.workspaceId);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">Orçamento</h1>
      <BudgetManager rows={rows} />
    </div>
  );
}
```

- [ ] **Step 6: Adicionar o link "Orçamento" no hub Mais**

Em `app/(app)/mais/espacos/page.tsx`, na seção Configurações, trocar o `<div className="flex flex-col gap-1">` (que hoje tem Categorias + Recorrências) por:

```tsx
        <div className="flex flex-col gap-1">
          <Link href="/mais/categorias" className="text-sm text-blue-600 underline">
            Gerenciar categorias
          </Link>
          <Link href="/mais/recorrencias" className="text-sm text-blue-600 underline">
            Recorrências
          </Link>
          <Link href="/mais/orcamento" className="text-sm text-blue-600 underline">
            Orçamento
          </Link>
        </div>
```

- [ ] **Step 7: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK (rota `/mais/orcamento` compila).

- [ ] **Step 8: Commit**

```bash
git add "app/(app)/mais/orcamento/page.tsx" components/BudgetManager.tsx "app/(app)/mais/espacos/page.tsx" test/ui/budgetManager.test.tsx
git commit -m "feat(fase4): tela Orçamento (definir orçamento + barra orçado/realizado) + link no Mais"
```

---

## Task 6: Dashboard — "Orçado vs realizado" + "Categoria no tempo"

**Files:**
- Create: `components/BudgetVsActualCard.tsx`
- Create: `components/CategoryOverTimeCard.tsx`
- Modify: `app/(app)/dashboard/page.tsx`

**Interfaces:**
- Consumes: `getBudgetOverview` + `BudgetRow` (Task 3); `getCategoryMonthlySpend` + `CategoryMonthPoint` (Task 4); `summarizeBudgetRow` (Task 1); `formatCents`.
- Produces: 2 widgets que substituem os `PlaceholderCard` "Fase 4".

- [ ] **Step 1: Implementar `components/BudgetVsActualCard.tsx`** (server component)

```tsx
import type { BudgetRow } from "@/lib/data/budgets";
import { summarizeBudgetRow } from "@/lib/domain/budget";
import { formatCents } from "@/lib/money";

export function BudgetVsActualCard({ rows }: { rows: BudgetRow[] }) {
  const budgeted = rows.filter((r) => r.orcadoCents > 0);
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Orçado vs realizado</p>
      {budgeted.length === 0 ? (
        <p className="text-sm text-gray-500">Defina orçamentos em Mais → Orçamento.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {budgeted.map((r) => {
            const s = summarizeBudgetRow(r);
            return (
              <li key={r.categoryId}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-700">{r.icon ? `${r.icon} ` : ""}{r.name}</span>
                  <span className="tabular-nums text-gray-500">{formatCents(r.realizadoCents)} / {formatCents(r.orcadoCents)}</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-100">
                  <div
                    className={`h-full ${s.status === "over" ? "bg-red-600" : s.status === "warn" ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${s.pct}%` }}
                  />
                </div>
                {(s.status === "over" || s.status === "warn") && (
                  <p className="mt-1 text-xs text-amber-600">
                    {s.status === "over" ? "Estourou o orçamento" : "Projeção ultrapassa o orçamento"}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Implementar `components/CategoryOverTimeCard.tsx`** (client, Recharts)

```tsx
"use client";

import { useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import type { CategoryMonthPoint } from "@/lib/data/budgets";

export function CategoryOverTimeCard({ points }: { points: CategoryMonthPoint[] }) {
  const categories = useMemo(() => {
    const totals = new Map<string, { name: string; total: number }>();
    for (const p of points) {
      const cur = totals.get(p.categoryId) ?? { name: p.name, total: 0 };
      cur.total += p.totalCents;
      totals.set(p.categoryId, cur);
    }
    return [...totals.entries()].sort((a, b) => b[1].total - a[1].total).map(([id, v]) => ({ id, name: v.name }));
  }, [points]);

  const [selected, setSelected] = useState<string>(categories[0]?.id ?? "");
  const data = useMemo(
    () => points.filter((p) => p.categoryId === selected).map((p) => ({ month: p.month, valor: p.totalCents / 100 })),
    [points, selected],
  );

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-800">Categoria no tempo</p>
        {categories.length > 0 && (
          <select
            aria-label="Categoria"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="rounded-lg border border-gray-300 px-2 py-1 text-xs"
          >
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>
      {data.length === 0 ? (
        <p className="text-sm text-gray-500">Sem gastos no período.</p>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data}>
            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={(value) => `R$ ${Number(value).toFixed(2)}`} />
            <Bar dataKey="valor" fill="#3b82f6" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Editar `app/(app)/dashboard/page.tsx`**

Adicionar imports (junto aos demais, após os imports de cartão da Fase 3):

```tsx
import { getBudgetOverview, getCategoryMonthlySpend } from "@/lib/data/budgets";
import { BudgetVsActualCard } from "@/components/BudgetVsActualCard";
import { CategoryOverTimeCard } from "@/components/CategoryOverTimeCard";
```

Adicionar `getBudgetOverview` e `getCategoryMonthlySpend` ao `Promise.all` (estendendo a desestruturação atual `[balance, projection, cashflow, spend, upcoming, pending, upcomingInvoices]`):

```tsx
  const [balance, projection, cashflow, spend, upcoming, pending, upcomingInvoices, budgetRows, categoryMonthly] = await Promise.all([
    getBalanceWithForecast(ctx.workspaceId),
    getProjection(ctx.workspaceId),
    getCashflow(ctx.workspaceId),
    getCategorySpend(ctx.workspaceId),
    getUpcoming(ctx.workspaceId),
    getPendingToConfirm(ctx.workspaceId),
    getUpcomingInvoices(ctx.workspaceId),
    getBudgetOverview(ctx.workspaceId),
    getCategoryMonthlySpend(ctx.workspaceId),
  ]);
```

Substituir os 2 placeholders de Fase 4:

```tsx
      <PlaceholderCard title="Orçado vs realizado" phase="Fase 4" />
      <PlaceholderCard title="Categoria no tempo" phase="Fase 4" />
```

por:

```tsx
      <BudgetVsActualCard rows={budgetRows} />
      <CategoryOverTimeCard points={categoryMonthly} />
```

Remover o import agora não usado de `PlaceholderCard` (linha `import { PlaceholderCard } from "@/components/PlaceholderCard";`) — esses eram os únicos usos; deixá-lo causaria erro de `no-unused-vars` no build.

- [ ] **Step 4: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK (sem `PlaceholderCard` não-usado).

- [ ] **Step 5: Rodar a suíte inteira**

Run: `npm test`
Expected: PASS (todos os arquivos, novos e pré-existentes).

- [ ] **Step 6: Commit**

```bash
git add components/BudgetVsActualCard.tsx components/CategoryOverTimeCard.tsx "app/(app)/dashboard/page.tsx"
git commit -m "feat(fase4): dashboard com Orçado vs realizado + Categoria no tempo"
```

---

## Task 7: Gate final + checklist de smoke

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Rodar o gate completo**

Run: `npm test` — Expected: toda a suíte verde.
Run: `npx tsc --noEmit` — Expected: 0 erro.
Run: `npm run build` — Expected: build sem erro (ESLint `no-explicit-any` incluído).

- [ ] **Step 2: Adicionar checklist de smoke ao `README.md`**

Acrescentar ao final do README (espelha as seções de smoke das fases anteriores):

```markdown
## Smoke test (Fase 4 — Orçamento)

> App rodando com Docker/Postgres no ar e login feito.

- [ ] Em Mais → Orçamento, definir um orçamento (ex: R$ 800) numa categoria de despesa; a barra aparece.
- [ ] Lançar uma despesa nessa categoria → "realizado" e a barra sobem (no Orçamento e no dashboard "Orçado vs realizado").
- [ ] Gastar acima do orçado → barra vermelha + "Estourou o orçamento".
- [ ] Uma despesa PENDING futura no mês na categoria empurra o "projetado" (alerta "Projeção ultrapassa o orçamento") sem mudar o realizado.
- [ ] Dashboard → "Categoria no tempo": trocar a categoria no seletor mostra o gasto mês a mês.
- [ ] Categoria de receita NÃO aparece na tela Orçamento.
```

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs(fase4): checklist de smoke manual da Fase 4"
```

- [ ] **Step 4: Finalização**

Usar a skill `superpowers:finishing-a-development-branch` para decidir merge/PR. Confirmar que o smoke manual ficou pendente pro usuário (subagents não navegam no browser).

---

## Self-Review (autor do plano)

**Spec coverage:**
- Decisões (monthlyBudgetCents, sem rollup, EXPENSE-only, projeção determinística, tela dedicada + 2 widgets, sem migration) → Tasks 1–7. ✔
- Domínio `summarizeBudgetRow` → Task 1. ✔
- `setCategoryBudgetSchema` + `setCategoryBudget` (0→null, rejeita não-EXPENSE/cross-WS) → Task 2. ✔
- `getBudgetOverview` (base em Category, mês no ON do JOIN, realizado/projetado, workspaceId explícito) → Task 3. ✔
- `getCategoryMonthlySpend` (janela, isolamento) → Task 4. ✔
- Tela `/mais/orcamento` + `BudgetManager` + link Mais → Task 5. ✔
- Dashboard `BudgetVsActualCard` + `CategoryOverTimeCard` (substitui placeholders, remove import) → Task 6. ✔
- Critério de pronto + smoke → Task 7. ✔

**Placeholder scan:** nenhum "TBD/TODO"; todo step de código tem o código.

**Type consistency:** `BudgetRow`/`CategoryMonthPoint` (Tasks 3/4) consumidos por Tasks 5/6 com os mesmos nomes; `summarizeBudgetRow(input)` (Task 1) recebe `{orcadoCents,realizadoCents,projetadoCents}` — `BudgetRow` tem exatamente esses campos, então `summarizeBudgetRow(r)` typecheck; `setCategoryBudget({categoryId, monthlyBudgetCents})` (Task 2) chamado igual no `BudgetManager` (Task 5). Reais entram via `reaisToCents` (mesma convenção do polish da Fase 3).

**Observações:** `getCategorySpend` (Fase 2) NÃO é reusado pelo `getBudgetOverview` de propósito — ele parte de `Transaction` e perderia categorias sem gasto; a query nova parte de `Category`. Compras de cartão entram no realizado naturalmente (são `EXPENSE` com `categoryId`), sem tratamento especial.
