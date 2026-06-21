# Fase 2 — Projeção: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o motor de projeção pra frente — recorrência (3 tipos), transações futuras/PENDING, confirmação/reconciliação, saldo previsto e um dashboard com 5 widgets reais + 2 placeholders.

**Architecture:** Abordagem A — materializar ocorrências futuras como `Transaction` PENDING (idempotente por `@@unique([recurringRuleId, date])`); saldo previsto = signed-SUM sobre PENDING, igual ao saldo da Fase 1. Geração on-demand no render dos RSC, via núcleo `generateDueOccurrencesWith(db, ws)` (recebe o `db` escopado, padrão da Fase 1) + wrapper `generateDueOccurrences(wsId)` que abre `withWorkspace`. Domínio puro (`recurrence.ts`, `projection.ts`) testável sem banco.

**Tech Stack:** Next.js 15.5.19 (App Router, Server Actions), React 19.2.7, Prisma 6.19.3, Auth.js v5, Tailwind v4, TanStack Query 5.101.0, **Recharts (novo)**, Vitest 3 + `@testcontainers/postgresql`, Postgres 16.

## Global Constraints

- Dinheiro sempre **inteiro em centavos** (`Int`); nunca float.
- Datas normalizadas a **meio-dia America/Sao_Paulo** (`+"T12:00:00-03:00"`). Brasil sem DST → offset fixo `-03:00`. "Hoje" via `todayInSP()` (`lib/validation/_shared.ts`).
- **Isolamento multi-tenant**: toda mutation via `defineAction` (abre `withWorkspace` + RLS GUC). Núcleos `*With(db, ws)` chamados no `db` em escopo; `lib/data/*` (`server-only`) abre `withWorkspace` só pra RSC; **nunca** abrir `withWorkspace` de dentro de uma action.
- Versões de dependência **pinadas exatas** (sem `^`), por convenção do projeto.
- `npm run build` roda ESLint `no-explicit-any` como **ERRO** — zero `as any` novo (use `ScopedPrismaClient` / casts tipados como o resto do código). Raw SQL via `(db as unknown as PrismaClient).$queryRaw`.
- Testes de action mockam **só** `../../lib/workspace` (`requireWorkspace`); **nunca** mockam `lib/tenant` — `withWorkspace` roda de verdade contra o testcontainer. Seed via `seedTwoWorkspaces()` (`test/helpers/seed.ts`: `WS_A`, `WS_B`, `USER_A`).
- Test runner: `npm test` (= `cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run`). Precisa de Docker no ar.
- A combinação `autoPost && isEstimate` **nunca** é criada (a action deriva os 2 booleanos do `kind`).
- Reconciliação: `PENDING` = não realizado (pode regenerar); `CLEARED` = histórico imutável.

---

## Task 1: Dependências, schema e migration

**Files:**
- Modify: `package.json` (adicionar `recharts` em dependencies, pinado exato)
- Modify: `prisma/schema.prisma` (FKs da `RecurringRule`, `@@unique`, índice)
- Create (gerado): `prisma/migrations/<timestamp>_fase2_recurrence_fks_idempotency/migration.sql`

**Interfaces:**
- Produces: schema com `RecurringRule.account`/`category` (FK), `Transaction @@unique([recurringRuleId, date])`, `@@index([workspaceId, status, date])`; `recharts` instalado.

- [ ] **Step 1: Instalar Recharts e pinar versão exata**

Run: `npm install recharts` — depois **edite `package.json`** removendo o `^` da linha do recharts (deixe a versão exata que resolveu), mantendo a ordem alfabética em `dependencies`.

**Prefira Recharts 3.x** (suporte nativo a React 19). Se o install reclamar de peer dep (`react-is` atrelado a outra versão de React), rode `npm install recharts --legacy-peer-deps`; se persistir, adicione um `overrides` de `react-is` compatível com React 19 no `package.json`. Não prossiga com warnings de peer não resolvidos.

Expected: `package.json` com `"recharts": "<x.y.z>"` (sem caret), `package-lock.json` atualizado, `npm ls recharts` sem erro de peer.

- [ ] **Step 2: Editar o schema — FKs da `RecurringRule`**

Em `prisma/schema.prisma`, no model `RecurringRule`, troque as linhas de `accountId`/`categoryId` mantendo-as e adicione as relações antes de `workspace`:

```prisma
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
  account      Account       @relation(fields: [accountId], references: [id], onDelete: Cascade)
  category     Category?     @relation(fields: [categoryId], references: [id])
  transactions Transaction[]

  @@index([workspaceId])
}
```

No model `Account`, adicione a back-relation após `invoices`:
```prisma
  invoices            CardInvoice[]
  recurringRules      RecurringRule[]
```
No model `Category`, adicione após `budgetOverrides`:
```prisma
  budgetOverrides    BudgetOverride[]
  recurringRules     RecurringRule[]
```

- [ ] **Step 3: Editar o schema — idempotência e índice na `Transaction`**

No model `Transaction`, troque o bloco de índices final:
```prisma
  @@unique([recurringRuleId, date])
  @@index([workspaceId, date])
  @@index([accountId, status])
  @@index([workspaceId, status, date])
```

- [ ] **Step 4: Criar a migration**

Run: `npx prisma migrate dev --name fase2_recurrence_fks_idempotency`
Expected: migration criada e aplicada; `prisma generate` roda automático; sem erro (não há linhas de `RecurringRule`, então a FK não viola nada).

- [ ] **Step 5: Rodar a suíte pra garantir que nada quebrou**

Run: `npm test`
Expected: 84/84 PASS (o schema novo é retrocompatível; o teste de isolamento de `RecurringRule` em `test/isolation/all-models.test.ts` agora cria a regra **com FK válida** — a factory já cria a `Account` pai no mesmo `db`, então passa).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json prisma/schema.prisma prisma/migrations
git commit -m "feat(fase2): migration — FKs de RecurringRule, unique de idempotência, índice de PENDING; +recharts"
```

---

## Task 2: Domínio puro — geração de datas de ocorrência

**Files:**
- Create: `lib/domain/recurrence.ts`
- Test: `test/domain/recurrence.test.ts`

**Interfaces:**
- Produces:
  - `noonSP(year: number, month1: number, day: number): Date` — Date a meio-dia SP; `getUTC*` parts == data SP.
  - `lastDayOfMonth(year: number, month1: number): number`
  - `addDays(d: Date, n: number): Date`
  - `addMonths(d: Date, n: number): Date` — preserva dia (clamp pro último dia do mês destino)
  - `type RuleForGen = { frequency: "WEEKLY"|"MONTHLY"|"YEARLY"; dayOfMonth: number | null; startDate: Date; endDate: Date | null }`
  - `occurrenceDates(rule: RuleForGen, fromInclusive: Date, toInclusive: Date): Date[]`

- [ ] **Step 1: Escrever os testes que falham**

Create `test/domain/recurrence.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import {
  noonSP, lastDayOfMonth, addDays, addMonths, occurrenceDates,
} from "../../lib/domain/recurrence";

const iso = (d: Date) => d.toISOString();

describe("helpers de data", () => {
  it("noonSP produz meio-dia SP (15:00Z) e getUTC* = data SP", () => {
    const d = noonSP(2026, 6, 10);
    expect(iso(d)).toBe("2026-06-10T15:00:00.000Z");
    expect(d.getUTCFullYear()).toBe(2026);
    expect(d.getUTCMonth()).toBe(5); // junho (0-based)
    expect(d.getUTCDate()).toBe(10);
  });

  it("lastDayOfMonth: fev 2026 = 28, fev 2024 = 29, abr = 30", () => {
    expect(lastDayOfMonth(2026, 2)).toBe(28);
    expect(lastDayOfMonth(2024, 2)).toBe(29);
    expect(lastDayOfMonth(2026, 4)).toBe(30);
  });

  it("addDays soma 7 dias mantendo meio-dia SP", () => {
    expect(iso(addDays(noonSP(2026, 1, 30), 7))).toBe("2026-02-06T15:00:00.000Z");
  });

  it("addMonths faz clamp pro último dia do mês destino", () => {
    expect(iso(addMonths(noonSP(2026, 1, 31), 1))).toBe("2026-02-28T15:00:00.000Z");
    expect(iso(addMonths(noonSP(2026, 1, 15), 12))).toBe("2027-01-15T15:00:00.000Z");
  });
});

describe("occurrenceDates", () => {
  const from = noonSP(2026, 6, 1);
  const to = noonSP(2026, 12, 31);

  it("MONTHLY dia 10 → uma por mês na janela", () => {
    const r = { frequency: "MONTHLY" as const, dayOfMonth: 10, startDate: noonSP(2026, 1, 10), endDate: null };
    const days = occurrenceDates(r, from, to).map((d) => d.getUTCDate() + "/" + (d.getUTCMonth() + 1));
    expect(days).toEqual(["10/6", "10/7", "10/8", "10/9", "10/10", "10/11", "10/12"]);
  });

  it("MONTHLY dia 31 → clamp pro último dia em meses curtos", () => {
    const r = { frequency: "MONTHLY" as const, dayOfMonth: 31, startDate: noonSP(2026, 1, 31), endDate: null };
    const got = occurrenceDates(r, noonSP(2026, 2, 1), noonSP(2026, 4, 30)).map((d) => iso(d).slice(0, 10));
    expect(got).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("WEEKLY → a cada 7 dias a partir do startDate", () => {
    const r = { frequency: "WEEKLY" as const, dayOfMonth: null, startDate: noonSP(2026, 6, 1), endDate: null };
    const got = occurrenceDates(r, noonSP(2026, 6, 1), noonSP(2026, 6, 30)).map((d) => d.getUTCDate());
    expect(got).toEqual([1, 8, 15, 22, 29]);
  });

  it("YEARLY → mesmo dia/mês do startDate todo ano", () => {
    const r = { frequency: "YEARLY" as const, dayOfMonth: null, startDate: noonSP(2026, 3, 5), endDate: null };
    const got = occurrenceDates(r, noonSP(2026, 1, 1), noonSP(2028, 12, 31)).map((d) => iso(d).slice(0, 10));
    expect(got).toEqual(["2026-03-05", "2027-03-05", "2028-03-05"]);
  });

  it("respeita endDate e não gera antes do startDate", () => {
    const r = { frequency: "MONTHLY" as const, dayOfMonth: 10, startDate: noonSP(2026, 7, 10), endDate: noonSP(2026, 9, 10) };
    const got = occurrenceDates(r, noonSP(2026, 1, 1), noonSP(2026, 12, 31)).map((d) => iso(d).slice(0, 10));
    expect(got).toEqual(["2026-07-10", "2026-08-10", "2026-09-10"]);
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- recurrence`
Expected: FAIL ("Cannot find module ../../lib/domain/recurrence").

- [ ] **Step 3: Implementar `lib/domain/recurrence.ts`**

```ts
export type Frequency = "WEEKLY" | "MONTHLY" | "YEARLY";

export type RuleForGen = {
  frequency: Frequency;
  dayOfMonth: number | null;
  startDate: Date;
  endDate: Date | null;
};

const DAY_MS = 86_400_000;

/** Date a meio-dia America/Sao_Paulo. Invariante: getUTC* devolvem a data SP. */
export function noonSP(year: number, month1: number, day: number): Date {
  const mm = String(month1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return new Date(`${year}-${mm}-${dd}T12:00:00-03:00`);
}

/** Último dia do mês (month1: 1-12). */
export function lastDayOfMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** SP não tem DST → somar dias é seguro com aritmética de ms. */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

/** Soma meses preservando o dia (clamp pro último dia do mês destino). */
export function addMonths(d: Date, n: number): Date {
  const y = d.getUTCFullYear();
  const m0 = d.getUTCMonth(); // 0-11
  const day = d.getUTCDate();
  const total = m0 + n;
  const ny = y + Math.floor(total / 12);
  const nm1 = (((total % 12) + 12) % 12) + 1; // 1-12
  const clampedDay = Math.min(day, lastDayOfMonth(ny, nm1));
  return noonSP(ny, nm1, clampedDay);
}

/** Datas de ocorrência em [fromInclusive, toInclusive], ancoradas no startDate da regra. */
export function occurrenceDates(rule: RuleForGen, fromInclusive: Date, toInclusive: Date): Date[] {
  const out: Date[] = [];
  const start = rule.startDate;
  const end = rule.endDate;
  if (fromInclusive > toInclusive) return out;

  if (rule.frequency === "WEEKLY") {
    let d = new Date(start.getTime());
    while (d < fromInclusive) d = addDays(d, 7);
    for (; d <= toInclusive; d = addDays(d, 7)) {
      if (d < start) continue;
      if (end && d > end) break;
      out.push(d);
    }
    return out;
  }

  const anchorDay = rule.dayOfMonth ?? start.getUTCDate();

  if (rule.frequency === "MONTHLY") {
    let y = fromInclusive.getUTCFullYear();
    let m = fromInclusive.getUTCMonth(); // 0-11
    // limite de segurança (janela nunca passa de ~12 meses, mas evita loop infinito)
    for (let i = 0; i < 600; i++) {
      const day = Math.min(anchorDay, lastDayOfMonth(y, m + 1));
      const d = noonSP(y, m + 1, day);
      if (d > toInclusive) break;
      if (d >= fromInclusive && d >= start && (!end || d <= end)) out.push(d);
      m++;
      if (m > 11) { m = 0; y++; }
    }
    return out;
  }

  // YEARLY — mês fixo do startDate
  const month1 = start.getUTCMonth() + 1;
  let y = fromInclusive.getUTCFullYear();
  for (let i = 0; i < 200; i++) {
    const day = Math.min(anchorDay, lastDayOfMonth(y, month1));
    const d = noonSP(y, month1, day);
    if (d > toInclusive) break;
    if (d >= fromInclusive && d >= start && (!end || d <= end)) out.push(d);
    y++;
  }
  return out;
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- recurrence`
Expected: PASS (todos os casos).

- [ ] **Step 5: Commit**

```bash
git add lib/domain/recurrence.ts test/domain/recurrence.test.ts
git commit -m "feat(fase2): domínio puro de geração de datas de recorrência (clamp, fuso SP)"
```

---

## Task 3: Domínio puro — projeção mensal

**Files:**
- Create: `lib/domain/projection.ts`
- Modify: `lib/domain/balance.ts` (extrair `signedAmountCents`, reusar em `accountBalance`)
- Test: `test/domain/projection.test.ts`

**Interfaces:**
- Consumes: nada externo.
- Produces:
  - `signedAmountCents(t: { type; transferDirection; amountCents }): number` (em `balance.ts`)
  - `type PendingDelta = { date: Date; deltaCents: number }`
  - `type MonthlyPoint = { month: string; balanceCents: number }`
  - `monthKeyOf(date: Date): string` — `"YYYY-MM"` em SP
  - `nextMonthKeys(todaySP: string, months: number): string[]`
  - `monthlyProjection(consolidadoNow: number, deltas: PendingDelta[], monthKeys: string[]): MonthlyPoint[]`

- [ ] **Step 1: Escrever os testes que falham**

Create `test/domain/projection.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { monthKeyOf, nextMonthKeys, monthlyProjection } from "../../lib/domain/projection";
import { signedAmountCents } from "../../lib/domain/balance";
import { noonSP } from "../../lib/domain/recurrence";

describe("signedAmountCents", () => {
  it("aplica o sinal por tipo/direção", () => {
    expect(signedAmountCents({ type: "INCOME", transferDirection: null, amountCents: 100 })).toBe(100);
    expect(signedAmountCents({ type: "EXPENSE", transferDirection: null, amountCents: 100 })).toBe(-100);
    expect(signedAmountCents({ type: "TRANSFER", transferDirection: "IN", amountCents: 100 })).toBe(100);
    expect(signedAmountCents({ type: "TRANSFER", transferDirection: "OUT", amountCents: 100 })).toBe(-100);
    expect(signedAmountCents({ type: "TRANSFER", transferDirection: null, amountCents: 100 })).toBe(0);
  });
});

describe("monthKeyOf / nextMonthKeys", () => {
  it("monthKeyOf usa a data SP", () => {
    expect(monthKeyOf(noonSP(2026, 6, 21))).toBe("2026-06");
  });
  it("nextMonthKeys gera N meses a partir de hoje (inclui o atual)", () => {
    expect(nextMonthKeys("2026-11-15", 3)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
});

describe("monthlyProjection", () => {
  it("acumula deltas PENDING até o fim de cada mês sobre o consolidado", () => {
    const deltas = [
      { date: noonSP(2026, 6, 10), deltaCents: -1200 },
      { date: noonSP(2026, 7, 5), deltaCents: 5000 },
    ];
    const pts = monthlyProjection(1000, deltas, ["2026-06", "2026-07", "2026-08"]);
    expect(pts).toEqual([
      { month: "2026-06", balanceCents: -200 },  // 1000 - 1200
      { month: "2026-07", balanceCents: 4800 },  // -200 + 5000
      { month: "2026-08", balanceCents: 4800 },  // sem novos deltas
    ]);
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- projection`
Expected: FAIL (módulos/símbolos inexistentes).

- [ ] **Step 3: Extrair `signedAmountCents` em `lib/domain/balance.ts`**

Substitua o conteúdo de `lib/domain/balance.ts` por:
```ts
import type { TxType, TxStatus, TransferDirection } from "@prisma/client";

export type BalanceTx = { type: TxType; transferDirection: TransferDirection | null; amountCents: number; status: TxStatus };

/** Valor com sinal (sem olhar status): +INCOME, −EXPENSE, IN/OUT da TRANSFER, 0 se indefinido. */
export function signedAmountCents(t: { type: TxType; transferDirection: TransferDirection | null; amountCents: number }): number {
  if (t.type === "INCOME") return t.amountCents;
  if (t.type === "EXPENSE") return -t.amountCents;
  if (t.type === "TRANSFER") {
    if (t.transferDirection === "IN") return t.amountCents;
    if (t.transferDirection === "OUT") return -t.amountCents;
  }
  return 0; // transferDirection null/desconhecido: não é leg válida — nunca subtrai silenciosamente
}

export function accountBalance(openingBalanceCents: number, txs: BalanceTx[]): number {
  let total = openingBalanceCents;
  for (const t of txs) {
    if (t.status !== "CLEARED") continue;
    total += signedAmountCents(t);
  }
  return total;
}
```

- [ ] **Step 4: Implementar `lib/domain/projection.ts`**

```ts
export type PendingDelta = { date: Date; deltaCents: number };
export type MonthlyPoint = { month: string; balanceCents: number };

/** "YYYY-MM" na data SP (datas vêm a meio-dia SP → getUTC* = data SP). */
export function monthKeyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** N chaves de mês a partir de hoje (inclui o mês atual). `todaySP` = "YYYY-MM-DD". */
export function nextMonthKeys(todaySP: string, months: number): string[] {
  const [y, m] = todaySP.split("-").map(Number);
  const out: string[] = [];
  let yy = y;
  let mm = m; // 1-12
  for (let i = 0; i < months; i++) {
    out.push(`${yy}-${String(mm).padStart(2, "0")}`);
    mm++;
    if (mm > 12) { mm = 1; yy++; }
  }
  return out;
}

/** Saldo acumulado no fim de cada mês: consolidado + Σ(deltas com mês <= mês do ponto). */
export function monthlyProjection(consolidadoNow: number, deltas: PendingDelta[], monthKeys: string[]): MonthlyPoint[] {
  return monthKeys.map((mk) => {
    const sum = deltas.reduce((s, d) => (monthKeyOf(d.date) <= mk ? s + d.deltaCents : s), 0);
    return { month: mk, balanceCents: consolidadoNow + sum };
  });
}
```

- [ ] **Step 5: Rodar e confirmar que passa (inclusive o teste antigo de balance)**

Run: `npm test -- projection balance`
Expected: PASS em `projection.test.ts`, `domain/balance.test.ts` e `data/balance.test.ts` (a refatoração preserva o comportamento).

- [ ] **Step 6: Commit**

```bash
git add lib/domain/projection.ts lib/domain/balance.ts test/domain/projection.test.ts
git commit -m "feat(fase2): domínio puro de projeção mensal + signedAmountCents reutilizável"
```

---

## Task 4: Motor de geração (núcleo + wrapper)

**Files:**
- Create: `lib/recurrence/generate.ts`
- Test: `test/recurrence/generate.test.ts`
- Test: `test/isolation/recurrence-generate.test.ts`

**Interfaces:**
- Consumes: `occurrenceDates`, `addMonths`, `noonSP` (Task 2); `withWorkspace`, `ScopedPrismaClient` (`lib/tenant`); `todayInSP` (`lib/validation/_shared`).
- Produces:
  - `generateDueOccurrencesWith(db: ScopedPrismaClient, workspaceId: string, horizonMonths?: number): Promise<void>` — NÚCLEO, recebe `db` escopado.
  - `generateDueOccurrences(workspaceId: string, horizonMonths?: number): Promise<void>` — WRAPPER RSC (abre `withWorkspace`).

- [ ] **Step 1: Escrever os testes de geração que falham**

Create `test/recurrence/generate.test.ts`:
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { generateDueOccurrences, generateDueOccurrencesWith } from "../../lib/recurrence/generate";
import { todayInSP } from "../../lib/validation/_shared";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function makeRule(data: Partial<{ autoPost: boolean; isEstimate: boolean; startDate: Date; frequency: "WEEKLY" | "MONTHLY" | "YEARLY"; dayOfMonth: number }>) {
  return withWorkspace(WS_A, async (db) => {
    const acc = await db.account.create({ data: { name: "Conta", type: "CHECKING" } });
    return db.recurringRule.create({
      data: {
        accountId: acc.id,
        type: "EXPENSE",
        name: "Aluguel",
        amountCents: 120000,
        frequency: data.frequency ?? "MONTHLY",
        dayOfMonth: data.dayOfMonth ?? 10,
        startDate: data.startDate ?? new Date(todayInSP() + "T12:00:00-03:00"),
        autoPost: data.autoPost ?? false,
        isEstimate: data.isEstimate ?? false,
      },
    });
  });
}

const countTx = (ruleId: string) =>
  withWorkspace(WS_A, (db) => db.transaction.count({ where: { recurringRuleId: ruleId } }));

describe("generateDueOccurrences", () => {
  it("materializa ~12 meses de ocorrências MONTHLY a partir de hoje", async () => {
    const rule = await makeRule({ frequency: "MONTHLY", dayOfMonth: 10 });
    await generateDueOccurrences(WS_A);
    const n = await countTx(rule.id);
    expect(n).toBeGreaterThanOrEqual(12);
    expect(n).toBeLessThanOrEqual(13);
  });

  it("é idempotente: rodar 2x não duplica", async () => {
    const rule = await makeRule({});
    await generateDueOccurrences(WS_A);
    const first = await countTx(rule.id);
    await generateDueOccurrences(WS_A);
    const second = await countTx(rule.id);
    expect(second).toBe(first);
  });

  it("FIXA_CONFIRMO (autoPost=false): todas as ocorrências ficam PENDING", async () => {
    const rule = await makeRule({ autoPost: false });
    await generateDueOccurrences(WS_A);
    const cleared = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: rule.id, status: "CLEARED" } }));
    expect(cleared).toBe(0);
  });

  it("ESTIMATIVA (isEstimate=true, autoPost=false): ocorrência vencida NÃO matura — segue PENDING", async () => {
    const rule = await makeRule({ autoPost: false, isEstimate: true });
    const yesterday = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() - 86_400_000);
    await withWorkspace(WS_A, (db) =>
      db.transaction.create({
        data: { accountId: rule.accountId, type: "EXPENSE", amountCents: 18000, date: yesterday, status: "PENDING", recurringRuleId: rule.id },
      }));
    await generateDueOccurrences(WS_A);
    const stillPending = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: rule.id, status: "PENDING", date: yesterday } }));
    expect(stillPending).toBe(1); // não-autoPost nunca é maturada automaticamente
  });

  it("maturação: ocorrência autoPost PENDING vencida vira CLEARED", async () => {
    const rule = await makeRule({ autoPost: true });
    // injeta manualmente uma ocorrência autoPost PENDING datada ONTEM
    const yesterday = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() - 86_400_000);
    await withWorkspace(WS_A, (db) =>
      db.transaction.create({
        data: { accountId: rule.accountId, type: "EXPENSE", amountCents: 120000, date: yesterday, status: "PENDING", recurringRuleId: rule.id },
      }));
    await generateDueOccurrences(WS_A);
    const stillPendingPast = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: rule.id, status: "PENDING", date: yesterday } }));
    expect(stillPendingPast).toBe(0); // virou CLEARED
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- generate`
Expected: FAIL ("Cannot find module ../../lib/recurrence/generate").

- [ ] **Step 3: Implementar `lib/recurrence/generate.ts`**

```ts
import type { TxStatus } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { occurrenceDates, addMonths, noonSP } from "../domain/recurrence";
import { todayInSP } from "../validation/_shared";

function todaySPNoon(): Date {
  const [y, m, d] = todayInSP().split("-").map(Number);
  return noonSP(y, m, d);
}

/** NÚCLEO: recebe o `db` JÁ escopado (tx de withWorkspace OU db de uma action). Não abre transação. */
export async function generateDueOccurrencesWith(
  db: ScopedPrismaClient,
  _workspaceId: string,
  horizonMonths = 12,
): Promise<void> {
  const today = todaySPNoon();
  const horizon = addMonths(today, horizonMonths);
  const rules = await db.recurringRule.findMany();

  for (const r of rules) {
    const from = r.startDate > today ? r.startDate : today;
    const dates = occurrenceDates(
      { frequency: r.frequency, dayOfMonth: r.dayOfMonth, startDate: r.startDate, endDate: r.endDate },
      from,
      horizon,
    );
    if (dates.length === 0) continue;
    const data = dates.map((d) => ({
      accountId: r.accountId,
      categoryId: r.categoryId,
      type: r.type,
      amountCents: r.amountCents,
      date: d,
      description: r.name,
      recurringRuleId: r.id,
      status: (r.autoPost && d.getTime() <= today.getTime() ? "CLEARED" : "PENDING") as TxStatus,
    }));
    await db.transaction.createMany({ data, skipDuplicates: true });
  }

  // Maturação: ocorrências autoPost que já eram PENDING e venceram → CLEARED.
  const autoIds = rules.filter((r) => r.autoPost).map((r) => r.id);
  if (autoIds.length) {
    await db.transaction.updateMany({
      where: { recurringRuleId: { in: autoIds }, status: "PENDING", date: { lte: today } },
      data: { status: "CLEARED" },
    });
  }
}

/** WRAPPER RSC: abre o próprio withWorkspace (único write fora de defineAction; precedente = seed). */
export async function generateDueOccurrences(workspaceId: string, horizonMonths = 12): Promise<void> {
  await withWorkspace(workspaceId, (db) => generateDueOccurrencesWith(db, workspaceId, horizonMonths));
}
```
> Nota: não há raw SQL aqui (por isso importamos só `TxStatus`, não `PrismaClient` — import não usado quebra o ESLint do build). O `createMany` recebe `data` sem `workspaceId` (a extension injeta).

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- generate`
Expected: PASS.

- [ ] **Step 5: Escrever o teste de isolamento da geração**

Create `test/isolation/recurrence-generate.test.ts`:
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { generateDueOccurrences } from "../../lib/recurrence/generate";
import { todayInSP } from "../../lib/validation/_shared";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("isolamento da geração de ocorrências", () => {
  it("gerar em WS_A não cria nada em WS_B", async () => {
    // Regra em WS_A
    await withWorkspace(WS_A, async (db) => {
      const acc = await db.account.create({ data: { name: "A", type: "CHECKING" } });
      await db.recurringRule.create({
        data: { accountId: acc.id, type: "EXPENSE", name: "R", amountCents: 100, frequency: "MONTHLY", dayOfMonth: 10, startDate: new Date(todayInSP() + "T12:00:00-03:00") },
      });
    });

    await generateDueOccurrences(WS_A);

    const inB = await withWorkspace(WS_B, (db) => db.transaction.count());
    expect(inB).toBe(0);
    const inA = await withWorkspace(WS_A, (db) => db.transaction.count());
    expect(inA).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 6: Rodar e confirmar que passa**

Run: `npm test -- recurrence-generate`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/recurrence/generate.ts test/recurrence/generate.test.ts test/isolation/recurrence-generate.test.ts
git commit -m "feat(fase2): motor de geração idempotente (núcleo+wrapper) + maturação autoPost + teste de isolamento"
```

---

## Task 5: Validação das regras de recorrência

**Files:**
- Create: `lib/validation/recurring.ts`
- Test: `test/validation/recurring.test.ts`

**Interfaces:**
- Produces: `createRecurringRuleSchema`, `updateRecurringRuleSchema`, `deleteRecurringRuleSchema`, `confirmPendingSchema`.

- [ ] **Step 1: Escrever os testes que falham**

Create `test/validation/recurring.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createRecurringRuleSchema, confirmPendingSchema } from "../../lib/validation/recurring";

const base = {
  name: "Aluguel", accountId: "acc1", type: "EXPENSE", amountCents: 120000,
  kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: "2026-06-10",
};

describe("createRecurringRuleSchema", () => {
  it("aceita uma regra MONTHLY válida", () => {
    expect(createRecurringRuleSchema.safeParse(base).success).toBe(true);
  });
  it("exige dayOfMonth em MONTHLY", () => {
    const r = createRecurringRuleSchema.safeParse({ ...base, dayOfMonth: undefined });
    expect(r.success).toBe(false);
  });
  it("WEEKLY não exige dayOfMonth", () => {
    const r = createRecurringRuleSchema.safeParse({ ...base, frequency: "WEEKLY", dayOfMonth: undefined });
    expect(r.success).toBe(true);
  });
  it("rejeita kind inválido e amount não-positivo", () => {
    expect(createRecurringRuleSchema.safeParse({ ...base, kind: "X" }).success).toBe(false);
    expect(createRecurringRuleSchema.safeParse({ ...base, amountCents: 0 }).success).toBe(false);
  });
});

describe("confirmPendingSchema", () => {
  it("aceita só id, ou id + finalAmountCents positivo", () => {
    expect(confirmPendingSchema.safeParse({ id: "t1" }).success).toBe(true);
    expect(confirmPendingSchema.safeParse({ id: "t1", finalAmountCents: 5000 }).success).toBe(true);
    expect(confirmPendingSchema.safeParse({ id: "t1", finalAmountCents: 0 }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- validation/recurring`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `lib/validation/recurring.ts`**

```ts
import { z } from "zod";
import { cents } from "./_shared";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const kind = z.enum(["AUTOMATICA", "FIXA_CONFIRMO", "ESTIMATIVA"]);
const frequency = z.enum(["WEEKLY", "MONTHLY", "YEARLY"]);
const txType = z.enum(["EXPENSE", "INCOME"]);
const dayOfMonth = z.number().int().min(1).max(31);

export const createRecurringRuleSchema = z
  .object({
    name: z.string().min(1),
    accountId: z.string().min(1),
    categoryId: z.string().nullish(),
    type: txType,
    amountCents: cents,
    kind,
    frequency,
    dayOfMonth: dayOfMonth.nullish(),
    startDate: ymd,
    endDate: ymd.nullish(),
  })
  .refine((v) => v.frequency === "WEEKLY" || v.dayOfMonth != null, {
    message: "Informe o dia do mês",
    path: ["dayOfMonth"],
  });

export const updateRecurringRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  accountId: z.string().min(1).optional(),
  categoryId: z.string().nullish(),
  type: txType.optional(),
  amountCents: cents.optional(),
  kind: kind.optional(),
  frequency: frequency.optional(),
  dayOfMonth: dayOfMonth.nullish(),
  startDate: ymd.optional(),
  endDate: ymd.nullish(),
});

export const deleteRecurringRuleSchema = z.object({ id: z.string().min(1) });

export const confirmPendingSchema = z.object({
  id: z.string().min(1),
  finalAmountCents: z.number().int().positive("Informe um valor maior que zero.").optional(),
});
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- validation/recurring`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/validation/recurring.ts test/validation/recurring.test.ts
git commit -m "feat(fase2): schemas zod de recorrência (kind enum, dayOfMonth condicional) + confirmPending"
```

---

## Task 6: Actions de recorrência + confirmação

**Files:**
- Create: `lib/actions/recurring.ts`
- Test: `test/actions/recurring.test.ts`

**Interfaces:**
- Consumes: `defineAction` (`ActionResult`), schemas (Task 5), `generateDueOccurrencesWith` (Task 4).
- Produces (Server Actions, cada uma `(raw) => Promise<ActionResult<...>>`):
  - `createRecurringRule`, `updateRecurringRule`, `deleteRecurringRule`, `confirmPending`.

- [ ] **Step 1: Escrever os testes que falham**

Create `test/actions/recurring.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { createRecurringRule, updateRecurringRule, deleteRecurringRule, confirmPending } from "../../lib/actions/recurring";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

async function makeAccount() {
  return withWorkspace(WS_A, (db) => db.account.create({ data: { name: "Conta", type: "CHECKING" } }));
}

describe("createRecurringRule", () => {
  it("cria a regra (derivando flags do kind) e já materializa ocorrências PENDING", async () => {
    const acc = await makeAccount();
    const res = await createRecurringRule({
      name: "Aluguel", accountId: acc.id, type: "EXPENSE", amountCents: 120000,
      kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: todayInSP(),
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.autoPost).toBe(false);
    expect(res.data.isEstimate).toBe(false);

    const pending = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: res.data.id, status: "PENDING" } }));
    expect(pending).toBeGreaterThanOrEqual(12);
  });

  it("AUTOMATICA → autoPost=true, isEstimate=false", async () => {
    const acc = await makeAccount();
    const res = await createRecurringRule({
      name: "Salário", accountId: acc.id, type: "INCOME", amountCents: 500000,
      kind: "AUTOMATICA", frequency: "MONTHLY", dayOfMonth: 5, startDate: todayInSP(),
    });
    expect(res.ok && res.data.autoPost).toBe(true);
    expect(res.ok && res.data.isEstimate).toBe(false);
  });
});

describe("updateRecurringRule — reconciliação", () => {
  it("muda o valor, regenera PENDING e mantém CLEARED como histórico", async () => {
    const acc = await makeAccount();
    const created = await createRecurringRule({
      name: "Aluguel", accountId: acc.id, type: "EXPENSE", amountCents: 120000,
      kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: todayInSP(),
    });
    if (!created.ok) throw new Error("ok");
    // Marca uma ocorrência como CLEARED (histórico)
    const one = await withWorkspace(WS_A, (db) =>
      db.transaction.findFirst({ where: { recurringRuleId: created.data.id } }));
    await withWorkspace(WS_A, (db) =>
      db.transaction.update({ where: { id: one!.id }, data: { status: "CLEARED", amountCents: 120000 } }));

    const upd = await updateRecurringRule({ id: created.data.id, amountCents: 150000 });
    expect(upd.ok).toBe(true);

    // A CLEARED sobreviveu com o valor antigo
    const histor = await withWorkspace(WS_A, (db) => db.transaction.findUnique({ where: { id: one!.id } }));
    expect(histor?.status).toBe("CLEARED");
    expect(histor?.amountCents).toBe(120000);

    // As PENDING foram regeneradas com o valor novo
    const pendings = await withWorkspace(WS_A, (db) =>
      db.transaction.findMany({ where: { recurringRuleId: created.data.id, status: "PENDING" } }));
    expect(pendings.length).toBeGreaterThan(0);
    expect(pendings.every((t) => t.amountCents === 150000)).toBe(true);
  });
});

describe("deleteRecurringRule — preserva histórico", () => {
  it("desvincula CLEARED (recurringRuleId=null), apaga PENDING e a regra", async () => {
    const acc = await makeAccount();
    const created = await createRecurringRule({
      name: "Aluguel", accountId: acc.id, type: "EXPENSE", amountCents: 120000,
      kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: todayInSP(),
    });
    if (!created.ok) throw new Error("ok");
    const one = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { recurringRuleId: created.data.id } }));
    await withWorkspace(WS_A, (db) => db.transaction.update({ where: { id: one!.id }, data: { status: "CLEARED" } }));

    const del = await deleteRecurringRule({ id: created.data.id });
    expect(del.ok).toBe(true);

    const histor = await withWorkspace(WS_A, (db) => db.transaction.findUnique({ where: { id: one!.id } }));
    expect(histor).not.toBeNull();
    expect(histor?.recurringRuleId).toBeNull();

    const rule = await withWorkspace(WS_A, (db) => db.recurringRule.findUnique({ where: { id: created.data.id } }));
    expect(rule).toBeNull();
    const pendingLeft = await withWorkspace(WS_A, (db) => db.transaction.count({ where: { status: "PENDING" } }));
    expect(pendingLeft).toBe(0);
  });
});

describe("confirmPending", () => {
  it("vira CLEARED e ajusta o valor quando finalAmountCents é passado", async () => {
    const acc = await makeAccount();
    const tx = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 18000, date: new Date(), status: "PENDING" } }));
    const res = await confirmPending({ id: tx.id, finalAmountCents: 21500 });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.status).toBe("CLEARED");
    expect(res.data.amountCents).toBe(21500);
  });

  it("rejeita confirmar algo que já está CLEARED", async () => {
    const acc = await makeAccount();
    const tx = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 100, date: new Date(), status: "CLEARED" } }));
    const res = await confirmPending({ id: tx.id });
    expect(res.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- actions/recurring`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `lib/actions/recurring.ts`**

```ts
"use server";
import { defineAction } from "./defineAction";
import type { ScopedPrismaClient } from "../tenant";
import { generateDueOccurrencesWith } from "../recurrence/generate";
import {
  createRecurringRuleSchema,
  updateRecurringRuleSchema,
  deleteRecurringRuleSchema,
  confirmPendingSchema,
} from "../validation/recurring";

type Kind = "AUTOMATICA" | "FIXA_CONFIRMO" | "ESTIMATIVA";

function deriveFlags(kind: Kind): { autoPost: boolean; isEstimate: boolean } {
  if (kind === "AUTOMATICA") return { autoPost: true, isEstimate: false };
  if (kind === "ESTIMATIVA") return { autoPost: false, isEstimate: true };
  return { autoPost: false, isEstimate: false }; // FIXA_CONFIRMO
}

function spDate(ymd: string): Date {
  return new Date(ymd + "T12:00:00-03:00");
}

async function assertRefs(db: ScopedPrismaClient, accountId: string, categoryId?: string | null) {
  if (!(await db.account.findUnique({ where: { id: accountId } })))
    throw new Error("Conta não pertence ao espaço");
  if (categoryId && !(await db.category.findUnique({ where: { id: categoryId } })))
    throw new Error("Categoria não pertence ao espaço");
}

export const createRecurringRule = defineAction(createRecurringRuleSchema, async (db, ctx, input) => {
  await assertRefs(db, input.accountId, input.categoryId);
  const { autoPost, isEstimate } = deriveFlags(input.kind);
  const rule = await db.recurringRule.create({
    data: {
      name: input.name,
      accountId: input.accountId,
      categoryId: input.categoryId ?? null,
      type: input.type,
      amountCents: input.amountCents,
      autoPost,
      isEstimate,
      frequency: input.frequency,
      dayOfMonth: input.dayOfMonth ?? null,
      startDate: spDate(input.startDate),
      endDate: input.endDate ? spDate(input.endDate) : null,
    },
  });
  await generateDueOccurrencesWith(db, ctx.workspaceId);
  return rule;
});

export const updateRecurringRule = defineAction(updateRecurringRuleSchema, async (db, ctx, input) => {
  const r = await db.recurringRule.findUnique({ where: { id: input.id } });
  if (!r) throw new Error("Recorrência não encontrada");
  if (input.accountId || input.categoryId !== undefined)
    await assertRefs(db, input.accountId ?? r.accountId, input.categoryId);
  const flags = input.kind ? deriveFlags(input.kind) : { autoPost: r.autoPost, isEstimate: r.isEstimate };
  const updated = await db.recurringRule.update({
    where: { id: input.id },
    data: {
      name: input.name ?? r.name,
      accountId: input.accountId ?? r.accountId,
      categoryId: input.categoryId === undefined ? r.categoryId : input.categoryId,
      type: input.type ?? r.type,
      amountCents: input.amountCents ?? r.amountCents,
      autoPost: flags.autoPost,
      isEstimate: flags.isEstimate,
      frequency: input.frequency ?? r.frequency,
      dayOfMonth: input.dayOfMonth === undefined ? r.dayOfMonth : input.dayOfMonth,
      startDate: input.startDate ? spDate(input.startDate) : r.startDate,
      endDate: input.endDate === undefined ? r.endDate : input.endDate ? spDate(input.endDate) : null,
    },
  });
  // Reconciliação: apaga PENDING desta regra e regenera; CLEARED é histórico (intocado).
  await db.transaction.deleteMany({ where: { recurringRuleId: input.id, status: "PENDING" } });
  await generateDueOccurrencesWith(db, ctx.workspaceId);
  return updated;
});

export const deleteRecurringRule = defineAction(deleteRecurringRuleSchema, async (db, _ctx, input) => {
  const r = await db.recurringRule.findUnique({ where: { id: input.id } });
  if (!r) throw new Error("Recorrência não encontrada");
  await db.transaction.updateMany({
    where: { recurringRuleId: input.id, status: "CLEARED" },
    data: { recurringRuleId: null },
  });
  await db.transaction.deleteMany({ where: { recurringRuleId: input.id, status: "PENDING" } });
  await db.recurringRule.delete({ where: { id: input.id } });
  return { id: input.id };
});

export const confirmPending = defineAction(confirmPendingSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.status !== "PENDING") throw new Error("Lançamento já confirmado");
  return db.transaction.update({
    where: { id: input.id },
    data: { status: "CLEARED", amountCents: input.finalAmountCents ?? t.amountCents },
  });
});
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- actions/recurring`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/actions/recurring.ts test/actions/recurring.test.ts
git commit -m "feat(fase2): actions de recorrência (create/update/delete) com reconciliação + confirmPending"
```

---

## Task 7: Quick-add aceita data futura → PENDING

**Files:**
- Modify: `lib/validation/_shared.ts` (helper `plusYearsSP` + `futureOkDate`)
- Modify: `lib/validation/transactions.ts` (usar `futureOkDate` em `createTransactionSchema`)
- Modify: `lib/actions/transactions.ts` (status por data + guarda de exclusão de ocorrência de regra + fix `description`=null)
- Modify: `components/QuickAddSheet.tsx` (dica "agendado")
- Test: `test/actions/transactions.test.ts` (adicionar casos)
- Test: `test/validation/schemas.test.ts` (ajustar o teste de "data futura" para refletir o novo teto)

**Interfaces:**
- Consumes: `todayInSP` (existente).
- Produces: `plusYearsSP(years)`, `futureOkDate`; `createTransaction` cria `PENDING` se `date > hoje`; `deleteTransaction` recusa apagar ocorrência PENDING de regra; `updateTransaction` respeita `description=null`.

> Esta task também quita 2 dívidas da Fase 1 (`updateTransaction` engolindo `description=null`) e fecha a **guarda contra ressurreição** da spec §5.4 (apagar uma PENDING de regra a traria de volta na geração idempotente).

- [ ] **Step 1: Escrever os testes que falham**

(a) No topo de `test/actions/transactions.test.ts`, **adicione ao bloco de imports** (junto dos outros, não no meio do arquivo — evita `import/first`):
```ts
import { todayInSP } from "../../lib/validation/_shared";
```
(b) **Anexe ao final** de `test/actions/transactions.test.ts` os 3 describes:
```ts
describe("createTransaction — data futura vira PENDING", () => {
  it("data > hoje (SP) → status PENDING; hoje → CLEARED", async () => {
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta Fut", type: "CHECKING" } }));

    // data futura SEGURA: hoje + ~400 dias (sempre válida, e < hoje+5 anos) — evita 29/02 inexistente
    const future = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
      .format(new Date(Date.now() + 400 * 86_400_000));

    const fut = await createTransaction({ accountId: account.id, type: "EXPENSE", amountCents: 1000, date: future });
    expect(fut.ok).toBe(true);
    if (!fut.ok) throw new Error("ok");
    expect(fut.data.status).toBe("PENDING");

    const now = await createTransaction({ accountId: account.id, type: "EXPENSE", amountCents: 1000, date: todayInSP() });
    expect(now.ok && now.data.status).toBe("CLEARED");
  });
});

describe("deleteTransaction — guarda de ocorrência de recorrência (spec §5.4)", () => {
  it("recusa apagar PENDING vinda de regra (ressuscitaria na geração); permite avulso", async () => {
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta", type: "CHECKING" } }));

    const occ = await withWorkspace(WS_A, async (db) => {
      const rule = await db.recurringRule.create({
        data: { accountId: account.id, type: "EXPENSE", name: "R", amountCents: 100, frequency: "MONTHLY", dayOfMonth: 10, startDate: new Date() },
      });
      return db.transaction.create({
        data: { accountId: account.id, type: "EXPENSE", amountCents: 100, date: new Date(), status: "PENDING", recurringRuleId: rule.id },
      });
    });
    const blocked = await deleteTransaction({ id: occ.id });
    expect(blocked.ok).toBe(false);

    const avulso = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: account.id, type: "EXPENSE", amountCents: 100, date: new Date(), status: "PENDING" } }));
    const ok = await deleteTransaction({ id: avulso.id });
    expect(ok.ok).toBe(true);
  });
});

describe("updateTransaction — description=null zera a descrição (dívida Fase 1)", () => {
  it("enviar description: null limpa o campo (não mantém o valor antigo)", async () => {
    const account = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Conta", type: "CHECKING" } }));
    const tx = await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: account.id, type: "EXPENSE", amountCents: 100, date: new Date(), description: "antigo", status: "CLEARED" } }));
    const res = await updateTransaction({ id: tx.id, description: null });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.description).toBeNull();
  });
});
```
(c) Em `test/validation/schemas.test.ts`, troque o teste "rejeita data futura" (que agora mentiria, pois futuro próximo passa a ser aceito):
```ts
  it("rejeita data muito distante (> hoje + 5 anos)", () => {
    // futureOkDate aceita futuro próximo (vira PENDING); só barra typo distante
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2999-01-01" }).success).toBe(false);
  });
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- actions/transactions`
Expected: FAIL no caso novo (hoje a data futura é rejeitada por `pastOrToday` → `ok:false`).

- [ ] **Step 3: Adicionar helpers em `lib/validation/_shared.ts`**

Acrescente ao final de `lib/validation/_shared.ts`:
```ts
// hoje + N anos (SP), como YYYY-MM-DD — teto de sanidade pra data futura
export function plusYearsSP(years: number): string {
  const [y, m, d] = todayInSP().split("-").map(Number);
  return `${y + years}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// aceita passado/hoje/futuro, mas barra typo (> hoje + 5 anos)
export const futureOkDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
  .refine((d) => d <= plusYearsSP(5), { message: "Data muito distante" });
```

- [ ] **Step 4: Usar `futureOkDate` em `createTransactionSchema`**

Em `lib/validation/transactions.ts`, troque o import e o campo `date` do `createTransactionSchema` (mantenha `pastOrToday` nos schemas de transferência):
```ts
import { z } from "zod";
import { cents, pastOrToday, futureOkDate } from "./_shared";

export const createTransactionSchema = z.object({
  accountId: z.string().min(1),
  categoryId: z.string().nullish(),
  type: z.enum(["EXPENSE", "INCOME"]),
  amountCents: cents,
  date: futureOkDate,
  description: z.string().nullish(),
});
```
> `updateTransactionSchema` deriva de `createTransactionSchema.partial()` — então passa a aceitar futuro também (ok). Os schemas de transfer continuam com `pastOrToday`.

- [ ] **Step 5: Atualizar `lib/actions/transactions.ts` (status por data + guarda + description=null)**

Substitua `lib/actions/transactions.ts` por (status por data no create; guarda de ocorrência de regra no delete; `description=null` respeitado no update):
```ts
"use server";
import { defineAction } from "./defineAction";
import type { ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import {
  createTransactionSchema,
  updateTransactionSchema,
  deleteTransactionSchema,
} from "../validation/transactions";

async function assertOwned(db: ScopedPrismaClient, accountId: string, categoryId?: string | null) {
  if (!(await db.account.findUnique({ where: { id: accountId } })))
    throw new Error("Conta não pertence ao espaço");
  if (categoryId && !(await db.category.findUnique({ where: { id: categoryId } })))
    throw new Error("Categoria não pertence ao espaço");
}

export const createTransaction = defineAction(createTransactionSchema, async (db, ctx, input) => {
  await assertOwned(db, input.accountId, input.categoryId);
  return db.transaction.create({
    data: {
      accountId: input.accountId,
      categoryId: input.categoryId ?? null,
      type: input.type,
      amountCents: input.amountCents,
      date: new Date(input.date + "T12:00:00-03:00"),
      description: input.description ?? null,
      status: input.date > todayInSP() ? "PENDING" : "CLEARED",
      createdByUserId: ctx.userId,
    },
  });
});

export const updateTransaction = defineAction(updateTransactionSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.transferGroupId) throw new Error("Use a edição de transferência");
  if (input.accountId || input.categoryId !== undefined)
    await assertOwned(db, input.accountId ?? t.accountId, input.categoryId);
  return db.transaction.update({
    where: { id: input.id },
    data: {
      accountId: input.accountId ?? t.accountId,
      categoryId: input.categoryId === undefined ? t.categoryId : input.categoryId,
      type: input.type ?? t.type,
      amountCents: input.amountCents ?? t.amountCents,
      date: input.date ? new Date(input.date + "T12:00:00-03:00") : t.date,
      description: input.description === undefined ? t.description : input.description,
    },
  });
});

export const deleteTransaction = defineAction(deleteTransactionSchema, async (db, _ctx, input) => {
  const t = await db.transaction.findUnique({ where: { id: input.id } });
  if (!t) throw new Error("Lançamento não encontrado");
  if (t.transferGroupId) throw new Error("Use a exclusão de transferência");
  if (t.recurringRuleId && t.status === "PENDING")
    throw new Error("Ocorrência de recorrência — pare ou edite pela recorrência");
  await db.transaction.delete({ where: { id: input.id } });
  return { id: input.id };
});
```
> A guarda só barra PENDING de regra (que a geração recriaria). CLEARED de regra é histórico e fica fora da janela de geração (`from = max(startDate, hoje)`), então não ressuscita — não precisa de guarda. Avulso (`recurringRuleId = null`) é apagável normalmente.

- [ ] **Step 6: Rodar e confirmar que passa**

Run: `npm test -- actions/transactions validation`
Expected: PASS (inclusive os testes antigos de transações, o de `schemas.test.ts` atualizado e os 3 novos describes).

- [ ] **Step 7: Dica visual de "agendado" no QuickAddSheet**

Em `components/QuickAddSheet.tsx`, logo após o bloco do input de data (depois do `</div>` que fecha o "Date"), adicione a dica condicional:
```tsx
          {date > todaySP() && (
            <p className="mt-1 text-xs text-amber-600">Agendado — entra como pendente.</p>
          )}
```
(O componente já tem a função `todaySP()` e o state `date`.)

- [ ] **Step 8: Commit**

```bash
git add lib/validation/_shared.ts lib/validation/transactions.ts lib/actions/transactions.ts components/QuickAddSheet.tsx test/actions/transactions.test.ts test/validation/schemas.test.ts
git commit -m "feat(fase2): quick-add futuro→PENDING; guarda de exclusão de ocorrência de regra; fix description=null"
```

---

## Task 8: Corrigir `groupByDay` para usar o dia em SP

**Files:**
- Modify: `lib/domain/groupByDay.ts`
- Test: `test/domain/groupByDay.test.ts` (adicionar caso de virada de meia-noite)

**Interfaces:**
- Produces: `groupByDay` agrupando pela **data SP** (não UTC). Mesma assinatura.

- [ ] **Step 1: Escrever o teste que falha (virada BRT)**

Substitua o conteúdo de `test/domain/groupByDay.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { groupByDay } from "../../lib/domain/groupByDay";

describe("groupByDay", () => {
  it("agrupa por dia (desc)", () => {
    const g = groupByDay([
      { date: new Date("2026-06-20T13:00:00Z") },
      { date: new Date("2026-06-19T13:00:00Z") },
      { date: new Date("2026-06-20T23:00:00Z") },
    ]);
    expect(g.map((x) => x.day)).toEqual(["2026-06-20", "2026-06-19"]);
    expect(g[0].items.length).toBe(2);
  });

  it("usa o dia em America/Sao_Paulo, não UTC (virada da meia-noite)", () => {
    // 2026-06-21T02:00:00Z = 2026-06-20 23:00 em SP → dia SP é 20, não 21
    const g = groupByDay([{ date: new Date("2026-06-21T02:00:00Z") }]);
    expect(g[0].day).toBe("2026-06-20");
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- groupByDay`
Expected: FAIL no caso da virada (hoje usa `toISOString` → "2026-06-21").

- [ ] **Step 3: Implementar a versão SP em `lib/domain/groupByDay.ts`**

```ts
const SP_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function spDayKey(d: Date): string {
  return SP_DAY.format(d); // "YYYY-MM-DD"
}

export function groupByDay<T extends { date: Date }>(
  items: T[]
): Array<{ day: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const it of [...items].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  )) {
    const day = spDayKey(it.date);
    let arr = map.get(day);
    if (!arr) map.set(day, (arr = []));
    arr.push(it);
  }
  return [...map.entries()].map(([day, items]) => ({ day, items }));
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- groupByDay`
Expected: PASS (ambos os casos).

- [ ] **Step 5: Commit**

```bash
git add lib/domain/groupByDay.ts test/domain/groupByDay.test.ts
git commit -m "fix(fase2): groupByDay agrupa pela data America/Sao_Paulo (não UTC) — dívida da Fase 1"
```

---

## Task 9: Camada de dados — projeção, fluxo, gastos, próximas, a-confirmar

**Files:**
- Create: `lib/data/projection.ts`
- Modify: `lib/data/transactions.ts` (filtro `status` em `listTransactions`)
- Test: `test/data/projection.test.ts`

**Interfaces:**
- Consumes: `withWorkspace`, `accountsWithBalance` (`lib/data/accounts`), domínio `monthlyProjection`/`nextMonthKeys`/`monthKeyOf`/`signedAmountCents`, `todayInSP`.
- Produces:
  - `getProjection(workspaceId, months?): Promise<MonthlyPoint[]>`
  - `getBalanceWithForecast(workspaceId): Promise<{ consolidado; disponivel; previstoFimMes }>`
  - `getCashflow(workspaceId, monthKey?): Promise<{ receita; despesa }>`
  - `getCategorySpend(workspaceId, monthKey?): Promise<Array<{ categoryId: string | null; name: string; icon: string | null; color: string | null; totalCents: number }>>`
  - `getUpcoming(workspaceId, days?): Promise<UpcomingItem[]>`
  - `getPendingToConfirm(workspaceId): Promise<PendingItem[]>`
  - `type UpcomingItem = { id: string; date: Date; description: string | null; accountName: string; type: TxType; transferDirection: TransferDirection | null; amountCents: number }`
  - `type PendingItem = UpcomingItem & { isEstimate: boolean }`
  - `listTransactions(workspaceId, f)` aceita `status?: TxStatus`.

- [ ] **Step 1: Escrever os testes que falham**

Create `test/data/projection.test.ts`:
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";
import { getProjection, getBalanceWithForecast, getCashflow, getCategorySpend, getUpcoming, getPendingToConfirm } from "../../lib/data/projection";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function seedAccountWithOpening(openingBalanceCents: number) {
  return withWorkspace(WS_A, (db) => db.account.create({ data: { name: "C", type: "CHECKING", openingBalanceCents } }));
}

function plusDays(n: number): Date {
  return new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() + n * 86_400_000);
}

function firstOfThisMonthSP(): Date {
  return new Date(todayInSP().slice(0, 7) + "-01T12:00:00-03:00");
}

describe("getBalanceWithForecast", () => {
  it("previstoFimMes = consolidado + PENDING até o fim do mês atual", async () => {
    const acc = await seedAccountWithOpening(100000); // R$1000 consolidado
    // PENDING ancorada no dia 1 do mês atual (SP) → garantidamente dentro do mês corrente
    await withWorkspace(WS_A, (db) =>
      db.transaction.create({ data: { accountId: acc.id, type: "EXPENSE", amountCents: 30000, date: firstOfThisMonthSP(), status: "PENDING" } }));
    const r = await getBalanceWithForecast(WS_A);
    expect(r.consolidado).toBe(100000);   // só CLEARED
    expect(r.previstoFimMes).toBe(70000); // 100000 − 30000 (PENDING do mês)
  });
});

describe("getProjection", () => {
  it("retorna 12 pontos mês a mês começando no mês atual", async () => {
    await seedAccountWithOpening(0);
    const pts = await getProjection(WS_A);
    expect(pts).toHaveLength(12);
    expect(pts[0].month).toBe(todayInSP().slice(0, 7));
  });
});

describe("getUpcoming / getPendingToConfirm", () => {
  it("upcoming traz PENDING futura; pending-to-confirm traz PENDING vencida", async () => {
    const acc = await seedAccountWithOpening(0);
    await withWorkspace(WS_A, (db) =>
      db.transaction.createMany({
        data: [
          { accountId: acc.id, type: "EXPENSE", amountCents: 1000, date: plusDays(3), status: "PENDING", description: "futura" },
          { accountId: acc.id, type: "EXPENSE", amountCents: 2000, date: plusDays(-1), status: "PENDING", description: "vencida" },
          { accountId: acc.id, type: "EXPENSE", amountCents: 3000, date: plusDays(-2), status: "CLEARED", description: "passada ok" },
        ],
      }));
    const up = await getUpcoming(WS_A, 30);
    expect(up.map((x) => x.description)).toContain("futura");
    expect(up.map((x) => x.description)).not.toContain("vencida");

    const pend = await getPendingToConfirm(WS_A);
    expect(pend.map((x) => x.description)).toContain("vencida");
    expect(pend.every((x) => typeof x.isEstimate === "boolean")).toBe(true);
  });
});

describe("getCashflow / getCategorySpend", () => {
  it("somam só CLEARED do mês corrente, por tipo e por categoria (PENDING não conta)", async () => {
    const acc = await seedAccountWithOpening(0);
    const cat = await withWorkspace(WS_A, (db) =>
      db.category.create({ data: { name: "Alimentação", type: "EXPENSE", icon: "🍽️", color: "#ef4444" } }));
    const day5 = new Date(todayInSP().slice(0, 7) + "-05T12:00:00-03:00"); // dia 5 do mês atual
    await withWorkspace(WS_A, (db) =>
      db.transaction.createMany({
        data: [
          { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 5000, date: day5, status: "CLEARED" },
          { accountId: acc.id, type: "INCOME", amountCents: 20000, date: day5, status: "CLEARED" },
          { accountId: acc.id, categoryId: cat.id, type: "EXPENSE", amountCents: 9999, date: day5, status: "PENDING" }, // não conta
        ],
      }));

    const cf = await getCashflow(WS_A);
    expect(cf.receita).toBe(20000);
    expect(cf.despesa).toBe(5000);

    const spend = await getCategorySpend(WS_A);
    expect(spend).toHaveLength(1);
    expect(spend[0].name).toBe("Alimentação");
    expect(spend[0].totalCents).toBe(5000);
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- data/projection`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `lib/data/projection.ts`**

```ts
import "server-only";
import type { PrismaClient, TxType, TransferDirection } from "@prisma/client";
import { withWorkspace } from "../tenant";
import { accountsWithBalance } from "./accounts";
import { signedAmountCents } from "../domain/balance";
import { monthlyProjection, nextMonthKeys, monthKeyOf, type MonthlyPoint } from "../domain/projection";
import { todayInSP } from "../validation/_shared";

export type UpcomingItem = {
  id: string;
  date: Date;
  description: string | null;
  accountName: string;
  type: TxType;
  transferDirection: TransferDirection | null;
  amountCents: number;
};
export type PendingItem = UpcomingItem & { isEstimate: boolean };

function consolidadoFrom(accounts: { balanceCents: number }[]): number {
  return accounts.reduce((s, a) => s + a.balanceCents, 0);
}

export async function getProjection(workspaceId: string, months = 12): Promise<MonthlyPoint[]> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = consolidadoFrom(accounts);
    const pending = await db.transaction.findMany({ where: { status: "PENDING" } });
    const deltas = pending.map((t) => ({ date: t.date, deltaCents: signedAmountCents(t) }));
    return monthlyProjection(consolidado, deltas, nextMonthKeys(todayInSP(), months));
  });
}

export async function getBalanceWithForecast(
  workspaceId: string,
): Promise<{ consolidado: number; disponivel: number; previstoFimMes: number }> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = consolidadoFrom(accounts);
    const thisMonth = todayInSP().slice(0, 7);
    const pending = await db.transaction.findMany({ where: { status: "PENDING" } });
    const upToMonthEnd = pending.reduce(
      (s, t) => (monthKeyOf(t.date) <= thisMonth ? s + signedAmountCents(t) : s),
      0,
    );
    return { consolidado, disponivel: consolidado, previstoFimMes: consolidado + upToMonthEnd };
  });
}

export async function getCashflow(
  workspaceId: string,
  monthKey = todayInSP().slice(0, 7),
): Promise<{ receita: number; despesa: number }> {
  return withWorkspace(workspaceId, async (db) => {
    // Invariante: toda data é gravada a meio-dia SP (= 15:00 UTC), longe da virada do mês,
    // então o mês do timestamp armazenado == o mês SP. `to_char(t.date,'YYYY-MM')` basta.
    const rows = (await (db as unknown as PrismaClient).$queryRaw`
      SELECT t.type AS "type", COALESCE(SUM(t."amountCents"), 0)::int AS "total"
      FROM "Transaction" t
      WHERE t."workspaceId" = ${workspaceId}
        AND t.status = 'CLEARED'
        AND to_char(t.date, 'YYYY-MM') = ${monthKey}
        AND t.type IN ('INCOME', 'EXPENSE')
      GROUP BY t.type`) as Array<{ type: TxType; total: number }>;
    const receita = Number(rows.find((r) => r.type === "INCOME")?.total ?? 0);
    const despesa = Number(rows.find((r) => r.type === "EXPENSE")?.total ?? 0);
    return { receita, despesa };
  });
}

export async function getCategorySpend(
  workspaceId: string,
  monthKey = todayInSP().slice(0, 7),
): Promise<Array<{ categoryId: string | null; name: string; icon: string | null; color: string | null; totalCents: number }>> {
  return withWorkspace(workspaceId, async (db) => {
    const rows = (await (db as unknown as PrismaClient).$queryRaw`
      SELECT c.id AS "categoryId", c.name AS "name", c.icon AS "icon", c.color AS "color",
             COALESCE(SUM(t."amountCents"), 0)::int AS "totalCents"
      FROM "Transaction" t
      LEFT JOIN "Category" c ON c.id = t."categoryId"
      WHERE t."workspaceId" = ${workspaceId}
        AND t.status = 'CLEARED'
        AND t.type = 'EXPENSE'
        AND to_char(t.date, 'YYYY-MM') = ${monthKey}
      GROUP BY c.id, c.name, c.icon, c.color
      ORDER BY "totalCents" DESC`) as Array<{ categoryId: string | null; name: string | null; icon: string | null; color: string | null; totalCents: number }>;
    return rows.map((r) => ({
      categoryId: r.categoryId,
      name: r.name ?? "Sem categoria",
      icon: r.icon,
      color: r.color,
      totalCents: Number(r.totalCents),
    }));
  });
}

export async function getUpcoming(workspaceId: string, days = 30): Promise<UpcomingItem[]> {
  return withWorkspace(workspaceId, async (db) => {
    const today = new Date(todayInSP() + "T12:00:00-03:00");
    const until = new Date(today.getTime() + days * 86_400_000);
    const rows = await db.transaction.findMany({
      where: { status: "PENDING", date: { gt: today, lte: until } },
      include: { account: true },
      orderBy: { date: "asc" },
    });
    return rows.map((t) => ({
      id: t.id,
      date: t.date,
      description: t.description,
      accountName: t.account.name,
      type: t.type,
      transferDirection: t.transferDirection,
      amountCents: t.amountCents,
    }));
  });
}

export async function getPendingToConfirm(workspaceId: string): Promise<PendingItem[]> {
  return withWorkspace(workspaceId, async (db) => {
    const today = new Date(todayInSP() + "T12:00:00-03:00");
    const rows = await db.transaction.findMany({
      where: { status: "PENDING", date: { lte: today } },
      include: { account: true, recurringRule: true },
      orderBy: { date: "asc" },
    });
    return rows.map((t) => ({
      id: t.id,
      date: t.date,
      description: t.description,
      accountName: t.account.name,
      type: t.type,
      transferDirection: t.transferDirection,
      amountCents: t.amountCents,
      isEstimate: t.recurringRule?.isEstimate ?? false,
    }));
  });
}
```

- [ ] **Step 4: Adicionar filtro `status` em `listTransactions`**

Substitua `lib/data/transactions.ts` por:
```ts
import "server-only";
import type { TxStatus } from "@prisma/client";
import { withWorkspace } from "../tenant";

export type TxFilters = { accountId?: string; categoryId?: string; from?: string; to?: string; status?: TxStatus };

export function listTransactions(workspaceId: string, f: TxFilters = {}) {
  return withWorkspace(workspaceId, (db) =>
    db.transaction.findMany({
      where: {
        accountId: f.accountId,
        categoryId: f.categoryId,
        status: f.status,
        date:
          f.from || f.to
            ? {
                gte: f.from ? new Date(f.from + "T00:00:00-03:00") : undefined,
                lte: f.to ? new Date(f.to + "T23:59:59-03:00") : undefined,
              }
            : undefined,
      },
      include: { account: true, category: true, createdBy: true },
      orderBy: { date: "desc" },
    }),
  );
}
```

- [ ] **Step 5: Rodar e confirmar que passa**

Run: `npm test -- data/projection actions/transactions`
Expected: PASS (a mudança em `listTransactions` é aditiva; os testes de filtro existentes continuam verdes).

- [ ] **Step 6: Commit**

```bash
git add lib/data/projection.ts lib/data/transactions.ts test/data/projection.test.ts
git commit -m "feat(fase2): camada de dados de projeção/fluxo/gastos/próximas/a-confirmar + filtro status"
```

---

## Task 10: Tela de Recorrências (CRUD) sob "Mais"

**Files:**
- Create: `app/(app)/mais/recorrencias/page.tsx`
- Create: `lib/data/recurring.ts` (`listRecurringRules`)
- Create: `components/RecurringManager.tsx` (client: lista + form)
- Modify: menu "Mais" (link) — ver Task 13/Step de navegação se houver índice de "Mais"; aqui adicionamos o link na própria página de espaços se existir um índice. (Confirmar local do menu "Mais" ao implementar.)
- Test: `test/data/recurring.test.ts`

**Interfaces:**
- Consumes: actions de recorrência (Task 6); `listAccounts`/`listCategoryTree` para selects.
- Produces: `listRecurringRules(workspaceId): Promise<RecurringRuleRow[]>` com `account`/`category` incluídos.

- [ ] **Step 1: Escrever o teste de dados que falha**

Create `test/data/recurring.test.ts`:
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";
import { listRecurringRules } from "../../lib/data/recurring";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("listRecurringRules", () => {
  it("lista as regras do espaço com conta e categoria", async () => {
    await withWorkspace(WS_A, async (db) => {
      const acc = await db.account.create({ data: { name: "Conta", type: "CHECKING" } });
      await db.recurringRule.create({
        data: { accountId: acc.id, type: "EXPENSE", name: "Aluguel", amountCents: 120000, frequency: "MONTHLY", dayOfMonth: 10, startDate: new Date(todayInSP() + "T12:00:00-03:00") },
      });
    });
    const rules = await listRecurringRules(WS_A);
    expect(rules).toHaveLength(1);
    expect(rules[0].name).toBe("Aluguel");
    expect(rules[0].account.name).toBe("Conta");
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- data/recurring`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `lib/data/recurring.ts`**

```ts
import "server-only";
import { withWorkspace } from "../tenant";

export function listRecurringRules(workspaceId: string) {
  return withWorkspace(workspaceId, (db) =>
    db.recurringRule.findMany({
      include: { account: true, category: true },
      orderBy: { name: "asc" },
    }),
  );
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- data/recurring`
Expected: PASS.

- [ ] **Step 5: Criar o componente client `components/RecurringManager.tsx`**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createRecurringRule, deleteRecurringRule } from "@/lib/actions/recurring";
import { formatCents } from "@/lib/money";

type Kind = "AUTOMATICA" | "FIXA_CONFIRMO" | "ESTIMATIVA";
type Freq = "WEEKLY" | "MONTHLY" | "YEARLY";

interface AccountOpt { id: string; name: string }
interface CatOpt { id: string; name: string; type: "EXPENSE" | "INCOME" }
interface RuleRow {
  id: string; name: string; amountCents: number; type: "EXPENSE" | "INCOME" | "TRANSFER";
  autoPost: boolean; isEstimate: boolean; frequency: Freq; dayOfMonth: number | null;
  account: { name: string }; category: { name: string } | null;
}

interface Props {
  rules: RuleRow[];
  accounts: AccountOpt[];
  categories: CatOpt[];
}

const KIND_LABEL: Record<Kind, string> = {
  AUTOMATICA: "Automática",
  FIXA_CONFIRMO: "Fixa, confirmo",
  ESTIMATIVA: "Estimativa",
};

function kindOf(r: RuleRow): Kind {
  if (r.autoPost) return "AUTOMATICA";
  return r.isEstimate ? "ESTIMATIVA" : "FIXA_CONFIRMO";
}

function todaySP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export function RecurringManager({ rules, accounts, categories }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [type, setType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [kind, setKind] = useState<Kind>("FIXA_CONFIRMO");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [frequency, setFrequency] = useState<Freq>("MONTHLY");
  const [dayOfMonth, setDayOfMonth] = useState("10");
  const [startDate, setStartDate] = useState(todaySP());

  const cats = categories.filter((c) => c.type === type);

  async function submit() {
    setError(null);
    setBusy(true);
    const amountCents = parseInt(amount.replace(/\D/g, ""), 10) || 0;
    const res = await createRecurringRule({
      name: name.trim(),
      accountId,
      categoryId: categoryId || undefined,
      type,
      amountCents,
      kind,
      frequency,
      dayOfMonth: frequency === "WEEKLY" ? undefined : parseInt(dayOfMonth, 10),
      startDate,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setOpen(false);
    setName("");
    setAmount("");
    router.refresh();
  }

  async function remove(id: string) {
    if (!confirm("Excluir esta recorrência? As ocorrências futuras pendentes somem; o histórico é mantido.")) return;
    const res = await deleteRecurringRule({ id });
    if (!res.ok) { alert(res.error.message); return; }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white"
      >
        {open ? "Cancelar" : "+ Nova recorrência"}
      </button>

      {open && (
        <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          {error && (
            <p role="alert" aria-live="polite" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            {(["EXPENSE", "INCOME"] as const).map((t) => (
              <button key={t} type="button" onClick={() => { setType(t); setCategoryId(""); }}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold ${type === t ? (t === "EXPENSE" ? "bg-red-500 text-white" : "bg-emerald-500 text-white") : "bg-zinc-100 text-zinc-600"}`}>
                {t === "EXPENSE" ? "Despesa" : "Receita"}
              </button>
            ))}
          </div>

          <fieldset className="space-y-1">
            <legend className="text-xs font-medium text-zinc-500">Tipo de recorrência</legend>
            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
                {KIND_LABEL[k]}
              </label>
            ))}
          </fieldset>

          <input className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="Nome (ex: Aluguel)" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" inputMode="numeric" placeholder="Valor (centavos)" value={amount} onChange={(e) => setAmount(e.target.value)} />

          <select className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>

          <select className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          <div className="flex gap-2">
            <select className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm" value={frequency} onChange={(e) => setFrequency(e.target.value as Freq)}>
              <option value="WEEKLY">Semanal</option>
              <option value="MONTHLY">Mensal</option>
              <option value="YEARLY">Anual</option>
            </select>
            {frequency !== "WEEKLY" && (
              <input className="w-24 rounded-lg border border-gray-300 px-3 py-2 text-sm" inputMode="numeric" placeholder="Dia" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)} aria-label="Dia do mês" />
            )}
          </div>

          <input type="date" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="Início" />

          <button type="button" onClick={submit} disabled={busy} className="w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "Salvando…" : "Salvar recorrência"}
          </button>
        </div>
      )}

      {rules.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white px-4 py-8 text-center text-sm text-gray-500">Nenhuma recorrência ainda.</p>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
          {rules.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-gray-900">{r.name}</div>
                <div className="text-xs text-gray-500">
                  {KIND_LABEL[kindOf(r)]} · {r.frequency === "WEEKLY" ? "Semanal" : r.frequency === "MONTHLY" ? `Mensal (dia ${r.dayOfMonth})` : `Anual (dia ${r.dayOfMonth})`} · {r.account.name}
                </div>
              </div>
              <div className="shrink-0 text-sm font-semibold tabular-nums">{formatCents(r.amountCents)}</div>
              <button type="button" onClick={() => remove(r.id)} className="shrink-0 text-xs text-red-600">excluir</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```
> A edição inline de regra (que chamaria `updateRecurringRule`, já pronto e testado na Task 6) fica como incremento futuro; por isso **não** importamos `updateRecurringRule` aqui (import não usado quebra o ESLint do build).

- [ ] **Step 6: Criar a página `app/(app)/mais/recorrencias/page.tsx`**

```tsx
import { requireWorkspace } from "@/lib/workspace";
import { listRecurringRules } from "@/lib/data/recurring";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { listCategoryTree } from "@/lib/data/categories";
import { RecurringManager } from "@/components/RecurringManager";
import type { CategoryNode } from "@/lib/domain/categoryTree";

function flatten(nodes: CategoryNode[], type: "EXPENSE" | "INCOME"): Array<{ id: string; name: string; type: "EXPENSE" | "INCOME" }> {
  const out: Array<{ id: string; name: string; type: "EXPENSE" | "INCOME" }> = [];
  for (const n of nodes) {
    out.push({ id: n.id, name: n.name, type });
    out.push(...flatten(n.children, type));
  }
  return out;
}

export default async function RecorrenciasPage() {
  const ctx = await requireWorkspace();
  const [rules, accounts, expense, income] = await Promise.all([
    listRecurringRules(ctx.workspaceId),
    getAccountsWithBalance(ctx.workspaceId),
    listCategoryTree(ctx.workspaceId, "EXPENSE"),
    listCategoryTree(ctx.workspaceId, "INCOME"),
  ]);

  const categories = [...flatten(expense, "EXPENSE"), ...flatten(income, "INCOME")];

  return (
    <div className="space-y-4 px-4 py-4">
      <h1 className="text-xl font-semibold text-gray-900">Recorrências</h1>
      <RecurringManager
        rules={rules.map((r) => ({
          id: r.id, name: r.name, amountCents: r.amountCents, type: r.type,
          autoPost: r.autoPost, isEstimate: r.isEstimate, frequency: r.frequency, dayOfMonth: r.dayOfMonth,
          account: { name: r.account.name }, category: r.category ? { name: r.category.name } : null,
        }))}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
        categories={categories}
      />
    </div>
  );
}
```

- [ ] **Step 7: Verificar build e lint**

Run: `npm run build`
Expected: build OK, sem erro de ESLint `no-explicit-any`, `no-unused-vars` nem de tipos. (O `RecurringManager` importa só `createRecurringRule` e `deleteRecurringRule` — não importe o que não usa.)

- [ ] **Step 8: Commit**

```bash
git add lib/data/recurring.ts components/RecurringManager.tsx "app/(app)/mais/recorrencias/page.tsx" test/data/recurring.test.ts
git commit -m "feat(fase2): tela de recorrências (CRUD com 3 tipos) sob Mais"
```

---

## Task 11: Banner/folha de confirmação ("A confirmar")

**Files:**
- Create: `components/ConfirmBanner.tsx` (client)
- Test: `test/ui/confirm-banner.test.tsx`

**Interfaces:**
- Consumes: `confirmPending` (Task 6); `PendingItem` (Task 9); `formatCents`.
- Produces: `<ConfirmBanner items={PendingItem[]} workspaceId={string} />` — renderiza nada se `items` vazio.

- [ ] **Step 1: Escrever o teste RTL que falha**

Create `test/ui/confirm-banner.test.tsx`:
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("../../lib/actions/recurring", () => ({ confirmPending: vi.fn(async () => ({ ok: true, data: {} })) }));

import { ConfirmBanner } from "../../components/ConfirmBanner";

const base = { id: "t1", date: new Date(), description: "Luz", accountName: "Conta", type: "EXPENSE" as const, transferDirection: null, amountCents: 18000, isEstimate: true };

describe("ConfirmBanner", () => {
  it("não renderiza nada quando não há itens", () => {
    const { container } = render(<ConfirmBanner items={[]} workspaceId="ws" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("mostra a contagem de itens a confirmar", () => {
    render(<ConfirmBanner items={[base]} workspaceId="ws" />);
    expect(screen.getByText(/A confirmar/)).toBeInTheDocument();
    expect(screen.getByText(/Luz/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm test -- confirm-banner`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `components/ConfirmBanner.tsx`**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmPending } from "@/lib/actions/recurring";
import { formatCents } from "@/lib/money";

interface Item {
  id: string;
  date: Date;
  description: string | null;
  accountName: string;
  type: "EXPENSE" | "INCOME" | "TRANSFER";
  transferDirection: "IN" | "OUT" | null;
  amountCents: number;
  isEstimate: boolean;
}

interface Props {
  items: Item[];
  workspaceId: string;
}

export function ConfirmBanner({ items }: Props) {
  const router = useRouter();
  const [openSheet, setOpenSheet] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) return null;

  async function confirm(item: Item) {
    setError(null);
    setBusyId(item.id);
    const raw = edits[item.id];
    const finalAmountCents = item.isEstimate && raw ? parseInt(raw.replace(/\D/g, ""), 10) : undefined;
    const res = await confirmPending({ id: item.id, finalAmountCents });
    setBusyId(null);
    if (!res.ok) { setError(res.error.message); return; }
    router.refresh();
  }

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
      <button type="button" onClick={() => setOpenSheet((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-sm font-semibold text-amber-800">⚠ A confirmar ({items.length})</span>
        <span className="text-xs text-amber-700">{openSheet ? "fechar" : "ver"}</span>
      </button>

      {error && <p role="alert" aria-live="assertive" className="mt-2 text-sm text-red-700">{error}</p>}

      {openSheet && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-gray-900">{it.description ?? "Lançamento"}</div>
                <div className="text-xs text-gray-500">{it.accountName}</div>
              </div>
              {it.isEstimate ? (
                <input
                  className="w-24 rounded border border-gray-300 px-2 py-1 text-sm"
                  inputMode="numeric"
                  defaultValue={String(it.amountCents)}
                  onChange={(e) => setEdits((m) => ({ ...m, [it.id]: e.target.value }))}
                  aria-label={`Valor de ${it.description ?? "lançamento"}`}
                />
              ) : (
                <span className="text-sm font-semibold tabular-nums">{formatCents(it.amountCents)}</span>
              )}
              <button type="button" disabled={busyId === it.id} onClick={() => confirm(it)} className="shrink-0 rounded bg-amber-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">
                {busyId === it.id ? "…" : "Confirmar"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm test -- confirm-banner`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/ConfirmBanner.tsx test/ui/confirm-banner.test.tsx
git commit -m "feat(fase2): ConfirmBanner — A confirmar (estimativa edita valor, fixa 1 toque) + aria-live"
```

---

## Task 12: Lançamentos — filtro de status, badge PENDENTE, A confirmar, Suspense

**Files:**
- Modify: `components/TxList.tsx` (badge PENDENTE)
- Modify: `components/TxFilters.tsx` (select de status)
- Modify: `app/(app)/lancamentos/page.tsx` (geração on-demand, default CLEARED, ConfirmBanner, Suspense)

**Interfaces:**
- Consumes: `generateDueOccurrences` (Task 4), `getPendingToConfirm` (Task 9), `ConfirmBanner` (Task 11), `listTransactions` com `status`.

- [ ] **Step 1: Badge PENDENTE no `TxList`**

Em `components/TxList.tsx`, dentro de `TxRow`, troque o bloco "Main info" para incluir o badge quando `tx.status === "PENDING"`. Substitua o `<div className="min-w-0 flex-1">…</div>` por:
```tsx
      {/* Main info */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-gray-900">{label}</span>
          {tx.status === "PENDING" && (
            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-700">
              Pendente
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <span className="truncate">{tx.account.name}</span>
          <span className="shrink-0">·</span>
          <span className="truncate">{whoCreated}</span>
        </div>
      </div>
```
> `tx.status` já existe no tipo `TxRow` (vem de `listTransactions`).

- [ ] **Step 2: Select de status no `TxFilters`**

Em `components/TxFilters.tsx`, **primeiro** troque a interface `TxFiltersProps` para incluir `status` no `current` (mostrando o bloco completo):
```tsx
interface TxFiltersProps {
  accounts: AccountWithBalance[];
  expenseCategories: CategoryNode[];
  incomeCategories: CategoryNode[];
  current: {
    accountId?: string;
    categoryId?: string;
    from?: string;
    to?: string;
    status?: string;
  };
}
```
Depois renderize, **antes** do filtro de conta, o select de status (lê `current.status`):
```tsx
      {/* Status filter */}
      <select
        className="flex-1 min-w-[130px] rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        value={current.status ?? "CLEARED"}
        onChange={(e) => update("status", e.target.value)}
        aria-label="Status"
      >
        <option value="ALL">Todos</option>
        <option value="PENDING">Pendentes</option>
        <option value="CLEARED">Confirmados</option>
      </select>
```
E inclua `status` no cálculo de `hasFilters`:
```tsx
  const hasFilters = !!(current.accountId || current.categoryId || current.from || current.to || (current.status && current.status !== "CLEARED"));
```
> `update("status", "ALL")` grava `?status=ALL`; a página trata `ALL` como "sem filtro de status".

- [ ] **Step 3: Atualizar a página de Lançamentos**

Substitua `app/(app)/lancamentos/page.tsx` por:
```tsx
import { Suspense } from "react";
import type { TxStatus } from "@prisma/client";
import { requireWorkspace } from "@/lib/workspace";
import { generateDueOccurrences } from "@/lib/recurrence/generate";
import { listTransactions } from "@/lib/data/transactions";
import { groupByDay } from "@/lib/domain/groupByDay";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { listCategoryTree } from "@/lib/data/categories";
import { getPendingToConfirm } from "@/lib/data/projection";
import { TxFilters } from "@/components/TxFilters";
import { TxList } from "@/components/TxList";
import { ConfirmBanner } from "@/components/ConfirmBanner";

interface Props {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}

export default async function LancamentosPage({ searchParams }: Props) {
  const ctx = await requireWorkspace();
  await generateDueOccurrences(ctx.workspaceId);
  const sp = await searchParams;

  const accountId = typeof sp.accountId === "string" ? sp.accountId : undefined;
  const categoryId = typeof sp.categoryId === "string" ? sp.categoryId : undefined;
  const from = typeof sp.from === "string" ? sp.from : undefined;
  const to = typeof sp.to === "string" ? sp.to : undefined;
  const statusParam = typeof sp.status === "string" ? sp.status : "CLEARED";
  const status: TxStatus | undefined = statusParam === "ALL" ? undefined : (statusParam as TxStatus);

  const [transactions, accounts, expenseCategories, incomeCategories, pending] = await Promise.all([
    listTransactions(ctx.workspaceId, { accountId, categoryId, from, to, status }),
    getAccountsWithBalance(ctx.workspaceId),
    listCategoryTree(ctx.workspaceId, "EXPENSE"),
    listCategoryTree(ctx.workspaceId, "INCOME"),
    getPendingToConfirm(ctx.workspaceId),
  ]);

  const groups = groupByDay(transactions);

  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <h1 className="text-xl font-semibold text-gray-900">Lançamentos</h1>

      <ConfirmBanner items={pending} workspaceId={ctx.workspaceId} />

      <Suspense fallback={null}>
        <TxFilters
          accounts={accounts}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          current={{ accountId, categoryId, from, to, status: statusParam }}
        />
      </Suspense>

      <TxList groups={groups} />
    </div>
  );
}
```

- [ ] **Step 4: Verificar build e suíte de UI**

Run: `npm run build && npm test -- quickadd confirm-banner`
Expected: build OK; testes de UI verdes.

- [ ] **Step 5: Commit**

```bash
git add components/TxList.tsx components/TxFilters.tsx "app/(app)/lancamentos/page.tsx"
git commit -m "feat(fase2): lançamentos com filtro de status, badge PENDENTE, A confirmar e Suspense"
```

---

## Task 13: Dashboard reconstruído (5 widgets reais + 2 placeholders)

**Files:**
- Modify: `components/BalanceCard.tsx` (campo "previsto fim do mês")
- Create: `components/ProjectionChart.tsx` (client, Recharts AreaChart)
- Create: `components/CategoryDonut.tsx` (client, Recharts PieChart)
- Create: `components/CashflowCard.tsx`
- Create: `components/UpcomingCard.tsx`
- Create: `components/PlaceholderCard.tsx`
- Modify: `app/(app)/dashboard/page.tsx` (geração + layout dos 7 slots)

**Interfaces:**
- Consumes: `getBalanceWithForecast`, `getProjection`, `getCashflow`, `getCategorySpend`, `getUpcoming`, `getPendingToConfirm` (Task 9); `generateDueOccurrences` (Task 4); `ConfirmBanner` (Task 11).

- [ ] **Step 1: Estender o `BalanceCard`**

Substitua `components/BalanceCard.tsx` por:
```tsx
import { formatCents } from "@/lib/money";

interface BalanceCardProps {
  consolidado: number;
  disponivel: number;
  previstoFimMes: number;
}

export function BalanceCard({ consolidado, disponivel, previstoFimMes }: BalanceCardProps) {
  return (
    <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 p-6 text-white shadow-lg">
      <p className="text-sm font-medium text-blue-100">Saldo consolidado</p>
      <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight">{formatCents(consolidado)}</p>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-blue-500/50 pt-4">
        <div>
          <p className="text-xs font-medium text-blue-200">Previsto fim do mês</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums">{formatCents(previstoFimMes)}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-blue-200">Disponível</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums">{formatCents(disponivel)}</p>
        </div>
      </div>
    </div>
  );
}
```
> Todos os consumidores do `BalanceCard` ficam só no dashboard (Step 7), que passa as 3 props.

- [ ] **Step 2: `ProjectionChart` (Recharts area)**

Create `components/ProjectionChart.tsx`:
```tsx
"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

interface Point { month: string; balanceCents: number }

const MONTH_LABEL = (m: string) => {
  const [, mm] = m.split("-");
  return ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(mm) - 1];
};

export function ProjectionChart({ points }: { points: Point[] }) {
  const data = points.map((p) => ({ label: MONTH_LABEL(p.month), reais: p.balanceCents / 100 }));
  return (
    <div className="h-48 w-full rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Projeção (12 meses)</p>
      <ResponsiveContainer width="100%" height="80%">
        <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={1} />
          <YAxis tick={{ fontSize: 10 }} width={48} />
          <Tooltip formatter={(v) => `R$ ${Number(v).toFixed(2)}`} />
          <Area type="monotone" dataKey="reais" stroke="#2563eb" fill="#bfdbfe" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 3: `CategoryDonut` (Recharts pie)**

Create `components/CategoryDonut.tsx`:
```tsx
"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCents } from "@/lib/money";

interface Row { categoryId: string | null; name: string; color: string | null; totalCents: number }

const FALLBACK = ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#10b981", "#ec4899", "#14b8a6", "#6366f1"];

export function CategoryDonut({ rows }: { rows: Row[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-4 text-center text-sm text-gray-500 shadow-sm">
        Sem gastos neste mês.
      </div>
    );
  }
  const data = rows.map((r, i) => ({ name: r.name, value: r.totalCents, fill: r.color ?? FALLBACK[i % FALLBACK.length] }));
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Gastos por categoria</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={40} outerRadius={64}>
              {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
            </Pie>
            <Tooltip formatter={(v) => formatCents(Number(v))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-1">
        {rows.slice(0, 5).map((r, i) => (
          <li key={r.categoryId ?? `none-${i}`} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color ?? FALLBACK[i % FALLBACK.length] }} />
              {r.name}
            </span>
            <span className="tabular-nums text-gray-600">{formatCents(r.totalCents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 4: `CashflowCard` e `UpcomingCard` e `PlaceholderCard`**

Create `components/CashflowCard.tsx`:
```tsx
import { formatCents } from "@/lib/money";

export function CashflowCard({ receita, despesa }: { receita: number; despesa: number }) {
  const saldo = receita - despesa;
  const pct = receita > 0 ? Math.min(100, Math.round((despesa / receita) * 100)) : 0;
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Fluxo do mês</p>
      <div className="flex justify-between text-sm">
        <span className="text-emerald-600">Receita {formatCents(receita)}</span>
        <span className="text-red-600">Despesa {formatCents(despesa)}</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100">
        <div className="h-full bg-red-400" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-gray-500">Saldo do mês: <span className="font-semibold tabular-nums">{formatCents(saldo)}</span> · {pct}% da receita consumida</p>
    </div>
  );
}
```

Create `components/UpcomingCard.tsx`:
```tsx
import { formatCents } from "@/lib/money";

interface Item { id: string; date: Date; description: string | null; accountName: string; type: "EXPENSE" | "INCOME" | "TRANSFER"; amountCents: number }

const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });

export function UpcomingCard({ items }: { items: Item[] }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Próximas contas (30 dias)</p>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500">Nada a vencer nos próximos 30 dias.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between py-2 text-sm">
              <span className="text-gray-600">{DAY.format(it.date)} · {it.description ?? "Lançamento"}</span>
              <span className={`tabular-nums font-medium ${it.type === "INCOME" ? "text-emerald-600" : "text-red-600"}`}>
                {it.type === "INCOME" ? "+" : "−"}{formatCents(it.amountCents)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

Create `components/PlaceholderCard.tsx`:
```tsx
export function PlaceholderCard({ title, phase }: { title: string; phase: string }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-center shadow-sm">
      <p className="text-sm font-semibold text-gray-500">{title}</p>
      <p className="mt-1 text-xs text-gray-400">⌛ disponível na {phase}</p>
    </div>
  );
}
```

- [ ] **Step 5: Reconstruir `app/(app)/dashboard/page.tsx`**

```tsx
import { requireWorkspace } from "@/lib/workspace";
import { generateDueOccurrences } from "@/lib/recurrence/generate";
import {
  getBalanceWithForecast, getProjection, getCashflow, getCategorySpend, getUpcoming, getPendingToConfirm,
} from "@/lib/data/projection";
import { BalanceCard } from "@/components/BalanceCard";
import { ProjectionChart } from "@/components/ProjectionChart";
import { CashflowCard } from "@/components/CashflowCard";
import { CategoryDonut } from "@/components/CategoryDonut";
import { UpcomingCard } from "@/components/UpcomingCard";
import { PlaceholderCard } from "@/components/PlaceholderCard";
import { ConfirmBanner } from "@/components/ConfirmBanner";

export default async function DashboardPage() {
  const ctx = await requireWorkspace();
  await generateDueOccurrences(ctx.workspaceId);

  const [balance, projection, cashflow, spend, upcoming, pending] = await Promise.all([
    getBalanceWithForecast(ctx.workspaceId),
    getProjection(ctx.workspaceId),
    getCashflow(ctx.workspaceId),
    getCategorySpend(ctx.workspaceId),
    getUpcoming(ctx.workspaceId),
    getPendingToConfirm(ctx.workspaceId),
  ]);

  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <h1 className="text-xl font-semibold text-gray-900">Painel</h1>

      <ConfirmBanner items={pending} workspaceId={ctx.workspaceId} />

      <BalanceCard consolidado={balance.consolidado} disponivel={balance.disponivel} previstoFimMes={balance.previstoFimMes} />
      <ProjectionChart points={projection} />
      <CashflowCard receita={cashflow.receita} despesa={cashflow.despesa} />
      <CategoryDonut rows={spend} />
      <UpcomingCard items={upcoming} />

      <PlaceholderCard title="Orçado vs realizado" phase="Fase 4" />
      <PlaceholderCard title="Categoria no tempo" phase="Fase 4" />
    </div>
  );
}
```

- [ ] **Step 6: Verificar build**

Run: `npm run build`
Expected: build OK (Recharts compila; sem `any`; sem erro de tipo). Se o Recharts gerar warning de SSR, garanta que `ProjectionChart`/`CategoryDonut` têm `"use client"` (têm).

- [ ] **Step 7: Commit**

```bash
git add components/BalanceCard.tsx components/ProjectionChart.tsx components/CategoryDonut.tsx components/CashflowCard.tsx components/UpcomingCard.tsx components/PlaceholderCard.tsx "app/(app)/dashboard/page.tsx"
git commit -m "feat(fase2): dashboard reconstruído — 5 widgets reais (Recharts) + 2 placeholders + A confirmar"
```

---

## Task 14: Link de Recorrências no menu "Mais" + smoke checklist

**Files:**
- Modify: `app/(app)/mais/espacos/page.tsx` (hub do "Mais": adicionar link "Recorrências" na seção "Configurações", ao lado de "Gerenciar categorias")
- Modify: `README.md` (adicionar checklist de smoke da Fase 2).

**Interfaces:** nenhuma nova; só navegação e docs.

> Contexto: o tab "Mais" do `BottomNav` aponta pra `/mais/espacos`, que funciona como hub. A seção "Configurações" dessa página já tem um `<Link href="/mais/categorias">Gerenciar categorias</Link>`. Adicionamos o link de Recorrências logo abaixo, replicando o markup.

- [ ] **Step 1: Adicionar o link "Recorrências" no hub do "Mais"**

Em `app/(app)/mais/espacos/page.tsx`, na seção "Configurações", troque o bloco do link de categorias por (adicionando o segundo link com o mesmo padrão):
```tsx
      <section>
        <h2 className="font-semibold mb-2">Configurações</h2>
        <div className="flex flex-col gap-1">
          <Link href="/mais/categorias" className="text-sm text-blue-600 underline">
            Gerenciar categorias
          </Link>
          <Link href="/mais/recorrencias" className="text-sm text-blue-600 underline">
            Recorrências
          </Link>
        </div>
      </section>
```
(`Link` já está importado nesse arquivo.)

- [ ] **Step 2: Verificar que o link aparece e navega**

Run: `npm run build`
Expected: build OK. (Smoke manual: em `/mais/espacos`, "Recorrências" aparece em Configurações e leva a `/mais/recorrencias`.)

- [ ] **Step 3: Adicionar checklist de smoke da Fase 2 ao README**

Em `README.md`, após a seção "Smoke test (Fase 1 — UI)", adicione uma nova seção:
```markdown
## Smoke test (Fase 2 — Projeção)

> App rodando com Docker/Postgres no ar e login feito.

### Recorrências
- [ ] Em Mais → Recorrências, crie "Aluguel" (Despesa, Fixa-confirmo, Mensal, dia 10): aparece na lista com badge "Fixa, confirmo".
- [ ] Crie "Salário" (Receita, Automática, Mensal, dia 5).
- [ ] Crie "Luz" (Despesa, Estimativa, Mensal, dia 15).

### Projeção & dashboard
- [ ] No Dashboard, o card de saldo mostra "Previsto fim do mês".
- [ ] O gráfico "Projeção (12 meses)" desenha a área mês a mês.
- [ ] "Próximas contas (30 dias)" lista as ocorrências futuras de aluguel/salário/luz a vencer.

### Confirmação
- [ ] Quando uma estimativa (Luz) vence, o banner "A confirmar (N)" aparece no Dashboard e em Lançamentos.
- [ ] Confirmar a Luz ajustando o valor real (ex: R$ 215) move-a para CLEARED e atualiza o saldo.
- [ ] Uma recorrência "Automática" (Salário) vencida entra como CLEARED sozinha (sem aparecer em "A confirmar").

### Futuro avulso
- [ ] No quick-add, escolha uma data futura: aparece a dica "Agendado — entra como pendente".
- [ ] O lançamento futuro entra como PENDENTE (visível no filtro "Pendentes" de Lançamentos) e some em "Próximas contas".

### Lançamentos
- [ ] O filtro de status (Todos / Pendentes / Confirmados) refiltra a lista; default = Confirmados.
- [ ] Lançamentos PENDENTES exibem o badge "Pendente".
```

- [ ] **Step 4: Commit**

```bash
git add "app/(app)/mais/espacos/page.tsx" README.md
git commit -m "feat(fase2): link de Recorrências no hub Mais + checklist de smoke da Fase 2"
```

---

## Task 15: Verificação final

**Files:** nenhum (só verificação).

- [ ] **Step 1: Suíte completa**

Run: `npm test`
Expected: TODOS verdes (84 antigos + os novos de Tasks 2-12). Se algum teste antigo quebrar, investigar antes de seguir.

- [ ] **Step 2: Build de produção + lint**

Run: `npm run build`
Expected: build OK, **zero** erro de ESLint `no-explicit-any`, zero erro de tipo.

- [ ] **Step 3: Conferência de cobertura da spec**

Confirme manualmente contra `docs/superpowers/specs/2026-06-21-financas-fase-2-projecao-design.md`:
- §4 migration (FKs, unique, índice) — Task 1 ✅
- §5.2 geração núcleo+wrapper, maturação (autoPost vira CLEARED; FIXA/ESTIMATIVA seguem PENDING) — Task 4 ✅
- §5.1 3 tipos / derivação de flags — Task 6 ✅
- §5.3 saldo previsto / projeção 12m — Tasks 3, 9 ✅
- §5.4 reconciliação (PENDING regenera / CLEARED imutável) — Task 6 ✅ ; **guarda contra ressurreição** (deleteTransaction recusa PENDING de regra) — Task 7 ✅
- §5.5 futuro avulso → PENDING — Task 7 ✅
- §7 UI (dashboard 7 slots, recorrências, confirmação, lançamentos, quick-add) — Tasks 10-13 ✅
- §8 mensagem "Informe um valor maior que zero." no confirmPending — Task 5 ✅
- §10 dívida Fase 1: groupByDay SP — Task 8 ✅ ; dashboard `take` (o novo dashboard usa queries agregadas, sem `slice` em massa) — Task 13 ✅ ; `updateTransaction` description=null — Task 7 ✅ ; Suspense no `useSearchParams` — Task 12 ✅

Se algum item acima não estiver de fato implementado, volte à task correspondente antes de concluir. (Permanecem deferidos, fora do escopo: `prompt()` da "+ nova" categoria, validação de ciclo/tipo de pai, seed bootstrap silencioso, `updateCategory` parentId→raiz.)

- [ ] **Step 4: Mensagem de conclusão**

Confirme que a branch `fase-2-projecao` está com todos os commits e pronta pra revisão/merge. O smoke manual do checklist (Task 14) é responsabilidade do usuário antes do merge.

---

## Notas de implementação
- **Geração on-demand**: roda no topo do render do Dashboard e de Lançamentos. É idempotente; render concorrente é seguro (unique + skipDuplicates).
- **Sem cron** nesta fase (a spec deixa como complemento futuro).
- **Recharts SSR**: os componentes de gráfico são `"use client"`; o dashboard é RSC e passa os dados já calculados como props (sem fetch no cliente).
- **Edição de regra na UI**: a Task 10 entrega criar + excluir; a edição inline (que chamaria `updateRecurringRule`, já pronto e testado na Task 6) fica como incremento futuro — adicione o import e o handler quando for implementá-la.
- **Confirmar PENDING futura**: na Fase 2, confirma-se uma ocorrência só quando ela vence (entra no `ConfirmBanner`). A linha PENDENTE futura em Lançamentos é informativa (badge), sem ação de confirmar antes da data — consistente com a spec §7.4 ("o filtro Pendentes **revela** as futuras"). Confirmar/editar futura antecipadamente fica deferido.
</content>
