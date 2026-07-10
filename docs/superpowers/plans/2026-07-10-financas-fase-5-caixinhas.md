# Fase 5 — Caixinhas (sinking funds) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reserva virtual por espaço (caixinhas) com ledger auditável (`SinkingFundEntry`), contribuição mensal automática on-demand (sem cron), aportes/resgates manuais, extrato por caixinha e disponível ajustado (`disponivel = consolidado − faturasDevidas − reservadoEmCaixinhas`).

**Architecture:** Ledger imutável `SinkingFundEntry` (AUTO | CONTRIBUTION | WITHDRAWAL); saldo da caixinha = signed-SUM das entries (a coluna `currentCents` é dropada). Motor on-demand no load do dashboard/tela (padrão `generateDueOccurrences`/`matureCardInvoices`), idempotente via `@@unique([fundId, monthKey])` + `createMany({ skipDuplicates })`. Camadas travadas das Fases 1–4: domínio puro → núcleo `*With(db, ws)` → action `defineAction` → `lib/data/*` (`server-only`) → UI.

**Tech Stack:** Next.js 15 (App Router, RSC), Prisma 6 + Postgres (RLS multi-tenant), zod 4, Vitest + testcontainers, Testing Library (jsdom), Tailwind 4.

## Global Constraints

- **Dinheiro = centavos inteiros (`Int`)**; nunca float no domínio/actions; conversão reais↔centavos só na borda da UI (`reaisToCents`/`formatCents`/`centsToReais` de `lib/money.ts`).
- **Datas a meio-dia SP** (`"YYYY-MM-DDT12:00:00-03:00"`); mês = `"YYYY-MM"` (`todayInSP().slice(0,7)` = mês corrente; `monthKeyOf(date)` em `lib/domain/projection.ts`).
- **`$queryRaw` fura a tenant extension** → todo SQL bruto leva `workspaceId` **explícito** no `WHERE`/`JOIN`; cast `(db as unknown as PrismaClient)`, **nunca** `any`.
- **ESLint `@typescript-eslint/no-explicit-any` é ERRO no build.**
- **Gate de TODA task de código: `npm test` + `npx tsc --noEmit` + `npm run build`** (os três; `npm test` precisa do Docker no ar — testcontainers).
- Multi-tenant: `findUnique`/`update`/`delete` by-id dependem da RLS dentro de `withWorkspace`; **nunca** passar `workspaceId` manual no client escopado.
- `app_user` é dono do schema → tabela nova **não precisa de GRANT**; precisa de `ENABLE`+`FORCE` RLS + policy `tenant_isolation` (mesmo padrão da migration `20260617233251_enable_rls`).
- **Nunca editar uma migration já aplicada** (checksum no `_prisma_migrations`) — a RLS da tabela nova vai numa migration NOVA.
- Núcleo `*With(db, ws)` recebe `db` JÁ escopado e **não abre** `withWorkspace`; wrapper (só p/ RSC) abre o próprio `withWorkspace`; **nunca** chamar wrapper de dentro de action.
- Testes de action mockam **só** `../../lib/workspace` (`requireWorkspace`); seed via `seedTwoWorkspaces()` de `test/helpers/seed.ts`.
- Mensagens de erro exatas: `"Saldo insuficiente na caixinha"`, `"Caixinha não encontrada"`.
- Sublabel do disponível no dashboard: `"após faturas e caixinhas"` (copy exata).

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `prisma/schema.prisma` (mod) | enum `SinkingFundEntryKind`, model `SinkingFundEntry`, `SinkingFund` +`createdAt`/`entries` −`currentCents`, `Workspace` +`sinkingFundEntries` |
| `prisma/migrations/20260710120000_fase5_caixinhas_ledger/migration.sql` (novo) | enum + tabela + FKs + unique/index + ALTER SinkingFund + RLS |
| `lib/tenant.ts` (mod) | `TENANT_MODEL_NAMES` += `"SinkingFundEntry"` (7 → 8) |
| `lib/domain/sinkingFund.ts` (novo) | `nextMonthKey`, `planAutoContributions`, `summarizeSinkingFund`, `sumSinkingFundEntries` (puro, sem Date/fuso) |
| `lib/validation/sinkingFunds.ts` (novo) | schemas zod create/update/amount/delete |
| `lib/actions/sinkingFunds.ts` (novo) | 5 actions via `defineAction` (1 transação cada) |
| `lib/data/sinkingFunds.ts` (novo, `server-only`) | `sinkingFundsWithBalanceWith` + `getSinkingFunds`, `reservedCentsWith`, `getSinkingFundEntries` |
| `lib/data/cardInvoices.ts` (mod) | extrai `invoiceDueCentsWith(db, ws, accounts)` (bloco cards→derived→devido) |
| `lib/data/accounts.ts` (mod) | `getConsolidatedBalance` → `disponivel = consolidado − devido − reservado` |
| `lib/data/projection.ts` (mod) | `getBalanceWithForecast` → idem |
| `lib/sinkingFund/generate.ts` (novo) | motor `ensureSinkingFundContributionsWith` + wrapper RSC |
| `app/(app)/mais/caixinhas/page.tsx` (novo) | RSC: ensure → funds+entries → manager |
| `components/SinkingFundManager.tsx` (novo) | cards, sheet criar/editar, contribuir/resgatar, extrato, excluir |
| `app/(app)/mais/espacos/page.tsx` (mod) | link "Caixinhas" |
| `app/(app)/dashboard/page.tsx` (mod) | chama o motor junto dos outros |
| `components/BalanceCard.tsx` (mod) | sublabel "após faturas e caixinhas" |
| `README.md` (mod) | seção "Smoke test (Fase 5 — Caixinhas)" |

Testes: `test/domain/sinkingFund.test.ts`, `test/actions/sinkingFunds.test.ts`, `test/data/sinkingFunds.test.ts`, `test/sinkingFund/generate.test.ts`, `test/ui/sinkingFundManager.test.tsx` (novos); `test/isolation/all-models.test.ts`, `test/isolation/drift.test.ts`, `test/data/balance.test.ts`, `test/data/projection.test.ts` (mod).

---

### Task 1: Migration — ledger `SinkingFundEntry`, drop `currentCents`, tenant 7→8

**Files:**
- Modify: `prisma/schema.prisma` (models `Workspace` e `SinkingFund`; enum + model novos no fim da seção CAIXINHAS)
- Create: `prisma/migrations/20260710120000_fase5_caixinhas_ledger/migration.sql`
- Modify: `lib/tenant.ts:6-9`
- Modify: `test/isolation/all-models.test.ts` (factory nova no objeto `MINIMAL`)
- Modify: `test/isolation/drift.test.ts:30-39`

**Interfaces:**
- Consumes: padrão RLS da migration `prisma/migrations/20260617233251_enable_rls/migration.sql` (função `app_current_workspace_id()` já existe no banco).
- Produces: delegate `db.sinkingFundEntry` no client escopado (extension injeta `workspaceId` em create/createMany — **não** passar manualmente); tipos Prisma `SinkingFundEntry`, `SinkingFundEntryKind`; `SinkingFund.createdAt: Date`; `SinkingFund` **sem** `currentCents`. Tasks 2–8 dependem disso.

- [ ] **Step 1: Escrever os testes que falham (tenant list + factory + drift)**

Em `lib/tenant.ts`, trocar:

```ts
export const TENANT_MODEL_NAMES = [
  "Account", "Category", "Transaction", "RecurringRule",
  "SinkingFund", "CardInvoice", "BudgetOverride",
] as const;
```

por:

```ts
export const TENANT_MODEL_NAMES = [
  "Account", "Category", "Transaction", "RecurringRule",
  "SinkingFund", "CardInvoice", "BudgetOverride", "SinkingFundEntry",
] as const;
```

Em `test/isolation/all-models.test.ts`, adicionar ao objeto `MINIMAL` (depois da factory `BudgetOverride`):

```ts
  SinkingFundEntry: async (db) => {
    const fund = await db.sinkingFund.create({
      data: { name: "S-E", targetCents: 1000, monthlyContributionCents: 100 },
    });
    return db.sinkingFundEntry.create({
      data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: 100 },
    });
  },
```

Em `test/isolation/drift.test.ts`, substituir o teste `"migração RLS cobre exatamente TENANT_MODELS"` inteiro por:

```ts
  it("migrações RLS cobrem exatamente TENANT_MODELS", () => {
    // Migration aplicada nunca é editada (checksum) — tabelas novas trazem RLS em migration própria.
    const sql = [
      "prisma/migrations/20260617233251_enable_rls/migration.sql",
      "prisma/migrations/20260710120000_fase5_caixinhas_ledger/migration.sql",
    ]
      .map((p) => fs.readFileSync(p, "utf8"))
      .join("\n");
    // As migrations usam ARRAY['Account','Category',...] com aspas simples.
    for (const m of TENANT_MODELS) {
      expect(sql).toContain(`'${m}'`);
    }
  });
```

- [ ] **Step 2: Rodar os testes de isolamento e ver falhar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/isolation`
Expected: FAIL — drift: `ENOENT ... 20260710120000_fase5_caixinhas_ledger/migration.sql` e/ou `SinkingFundEntry está em TENANT_MODELS mas não declara workspaceId no schema`; all-models: erro no delegate `sinkingFundEntry` (não existe no client).

- [ ] **Step 3: Atualizar o schema Prisma**

Em `prisma/schema.prisma`, no model `Workspace`, adicionar a relação (depois de `sinkingFunds   SinkingFund[]`):

```prisma
  sinkingFundEntries SinkingFundEntry[]
```

Substituir o bloco `===== CAIXINHAS =====` inteiro por:

```prisma
// ===== CAIXINHAS =====
model SinkingFund {
  id                       String             @id @default(cuid())
  workspaceId              String
  name                     String
  targetCents              Int
  monthlyContributionCents Int
  dueDate                  DateTime?
  createdAt                DateTime           @default(now())
  workspace                Workspace          @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  entries                  SinkingFundEntry[]

  @@index([workspaceId])
}

enum SinkingFundEntryKind {
  AUTO         // contribuição mensal automática (motor)
  CONTRIBUTION // aporte manual (inclui o depósito inicial do create)
  WITHDRAWAL   // resgate manual
}

model SinkingFundEntry {
  id          String               @id @default(cuid())
  workspaceId String
  fundId      String
  kind        SinkingFundEntryKind
  amountCents Int                  // sempre positivo; sinal vem do kind
  monthKey    String?              // "YYYY-MM" só p/ AUTO; NULL nas manuais (NULLs não colidem no unique)
  createdAt   DateTime             @default(now())
  fund        SinkingFund          @relation(fields: [fundId], references: [id], onDelete: Cascade)
  workspace   Workspace            @relation(fields: [workspaceId], references: [id], onDelete: Cascade)

  @@unique([fundId, monthKey])
  @@index([workspaceId])
}
```

(Repare: `currentCents` foi removido — nenhum código o consome, verificado por grep.)

- [ ] **Step 4: Escrever a migration SQL (à mão, uma só)**

Create `prisma/migrations/20260710120000_fase5_caixinhas_ledger/migration.sql`:

```sql
-- CreateEnum
CREATE TYPE "SinkingFundEntryKind" AS ENUM ('AUTO', 'CONTRIBUTION', 'WITHDRAWAL');

-- AlterTable: createdAt (âncora do 1º mês da automática) + drop currentCents (ledger é a fonte de verdade)
ALTER TABLE "SinkingFund" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "SinkingFund" DROP COLUMN "currentCents";

-- CreateTable
CREATE TABLE "SinkingFundEntry" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "kind" "SinkingFundEntryKind" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "monthKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SinkingFundEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (unique (fundId, monthKey) já serve de index prefixado em fundId)
CREATE UNIQUE INDEX "SinkingFundEntry_fundId_monthKey_key" ON "SinkingFundEntry"("fundId", "monthKey");
CREATE INDEX "SinkingFundEntry_workspaceId_idx" ON "SinkingFundEntry"("workspaceId");

-- AddForeignKey
ALTER TABLE "SinkingFundEntry" ADD CONSTRAINT "SinkingFundEntry_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "SinkingFund"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SinkingFundEntry" ADD CONSTRAINT "SinkingFundEntry_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS (mesmo padrão/função da migration enable_rls da Fase 0; app_user é dono → sem GRANT)
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY['SinkingFundEntry'];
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

(O DO-block com `ARRAY['SinkingFundEntry']` mantém o formato `'Nome'` que o drift test procura.)

- [ ] **Step 5: Regenerar o client Prisma**

Run: `npx prisma generate`
Expected: `Generated Prisma Client` sem erro.

- [ ] **Step 6: Rodar os testes de isolamento e ver passar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/isolation`
Expected: PASS — all-models agora itera 8 models (2 its cada), drift verde.

- [ ] **Step 7: Gate completo**

Run: `npm test` → suite toda verde. Run: `npx tsc --noEmit` → 0 erros. Run: `npm run build` → build ok.

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260710120000_fase5_caixinhas_ledger/migration.sql lib/tenant.ts test/isolation/all-models.test.ts test/isolation/drift.test.ts
git commit -m "feat(fase5): ledger SinkingFundEntry (migration + RLS + tenant 7->8) e drop currentCents"
```

---

### Task 2: Domínio puro — `lib/domain/sinkingFund.ts`

**Files:**
- Create: `lib/domain/sinkingFund.ts`
- Test: `test/domain/sinkingFund.test.ts`

**Interfaces:**
- Consumes: nada (puro; aritmética de `"YYYY-MM"` por string — sem `Date`, sem fuso).
- Produces (Tasks 3, 6, 7 usam exatamente estas assinaturas):
  - `nextMonthKey(mk: string): string`
  - `planAutoContributions(input: { createdAtMonthKey: string; lastAutoMonthKey: string | null; nowMonthKey: string; monthlyCents: number; targetCents: number; currentCents: number }): PlannedContribution[]` com `type PlannedContribution = { monthKey: string; amountCents: number }`
  - `summarizeSinkingFund(input: { targetCents: number; currentCents: number; monthlyCents: number }): { pct: number; faltamCents: number; status: SinkingFundStatus }` com `type SinkingFundStatus = "completa" | "em-andamento" | "pausada"`
  - `sumSinkingFundEntries(entries: Array<{ kind: "AUTO" | "CONTRIBUTION" | "WITHDRAWAL"; amountCents: number }>): number` (signed-SUM em TS; usado pelo withdraw)

- [ ] **Step 1: Escrever os testes que falham**

Create `test/domain/sinkingFund.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  nextMonthKey,
  planAutoContributions,
  summarizeSinkingFund,
  sumSinkingFundEntries,
} from "../../lib/domain/sinkingFund";

describe("nextMonthKey", () => {
  it("incrementa o mês e vira o ano", () => {
    expect(nextMonthKey("2026-01")).toBe("2026-02");
    expect(nextMonthKey("2026-12")).toBe("2027-01");
  });
});

describe("planAutoContributions", () => {
  const base = { lastAutoMonthKey: null, nowMonthKey: "2026-07", monthlyCents: 500, targetCents: 100000, currentCents: 0 };

  it("sem AUTO anterior gera desde o mês de criação (inclusive) até o mês corrente", () => {
    const plan = planAutoContributions({ ...base, createdAtMonthKey: "2026-05" });
    expect(plan).toEqual([
      { monthKey: "2026-05", amountCents: 500 },
      { monthKey: "2026-06", amountCents: 500 },
      { monthKey: "2026-07", amountCents: 500 },
    ]);
  });

  it("cap exato na meta: última contribuição é parcial (meta 1200, mensal 500 -> 500/500/200)", () => {
    const plan = planAutoContributions({
      createdAtMonthKey: "2026-01", lastAutoMonthKey: null, nowMonthKey: "2026-12",
      monthlyCents: 500, targetCents: 1200, currentCents: 0,
    });
    expect(plan).toEqual([
      { monthKey: "2026-01", amountCents: 500 },
      { monthKey: "2026-02", amountCents: 500 },
      { monthKey: "2026-03", amountCents: 200 },
    ]);
  });

  it("mensal 0 (pausada) -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-01", monthlyCents: 0 })).toEqual([]);
  });

  it("saldo >= meta -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-01", targetCents: 1000, currentCents: 1000 })).toEqual([]);
  });

  it("retoma do mês seguinte ao último AUTO (N meses atrasados de uma vez)", () => {
    const plan = planAutoContributions({ ...base, createdAtMonthKey: "2026-01", lastAutoMonthKey: "2026-03" });
    expect(plan.map((p) => p.monthKey)).toEqual(["2026-04", "2026-05", "2026-06", "2026-07"]);
  });

  it("último AUTO = mês corrente -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-01", lastAutoMonthKey: "2026-07" })).toEqual([]);
  });

  it("mês de criação no futuro -> []", () => {
    expect(planAutoContributions({ ...base, createdAtMonthKey: "2026-08" })).toEqual([]);
  });

  it("aporte manual alto reduz a próxima AUTO (cap via currentCents)", () => {
    const plan = planAutoContributions({
      createdAtMonthKey: "2026-01", lastAutoMonthKey: "2026-06", nowMonthKey: "2026-07",
      monthlyCents: 500, targetCents: 1200, currentCents: 1100,
    });
    expect(plan).toEqual([{ monthKey: "2026-07", amountCents: 100 }]);
  });
});

describe("summarizeSinkingFund", () => {
  it("pct com clamp em 100 e faltam 0 quando passa da meta", () => {
    const s = summarizeSinkingFund({ targetCents: 1000, currentCents: 1500, monthlyCents: 100 });
    expect(s).toEqual({ pct: 100, faltamCents: 0, status: "completa" });
  });
  it("status em-andamento e pct arredondado", () => {
    const s = summarizeSinkingFund({ targetCents: 1200, currentCents: 500, monthlyCents: 100 });
    expect(s.pct).toBe(42); // round(500/1200*100)
    expect(s.faltamCents).toBe(700);
    expect(s.status).toBe("em-andamento");
  });
  it("status pausada quando mensal 0 e ainda falta", () => {
    expect(summarizeSinkingFund({ targetCents: 1000, currentCents: 100, monthlyCents: 0 }).status).toBe("pausada");
  });
});

describe("sumSinkingFundEntries", () => {
  it("AUTO e CONTRIBUTION somam; WITHDRAWAL subtrai", () => {
    expect(sumSinkingFundEntries([
      { kind: "AUTO", amountCents: 500 },
      { kind: "CONTRIBUTION", amountCents: 300 },
      { kind: "WITHDRAWAL", amountCents: 200 },
    ])).toBe(600);
    expect(sumSinkingFundEntries([])).toBe(0);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/domain/sinkingFund.test.ts`
Expected: FAIL — `Cannot find module '../../lib/domain/sinkingFund'`.

- [ ] **Step 3: Implementar o domínio**

Create `lib/domain/sinkingFund.ts`:

```ts
export type PlannedContribution = { monthKey: string; amountCents: number };
export type SinkingFundStatus = "completa" | "em-andamento" | "pausada";

/** "2026-12" -> "2027-01". Aritmética pura de "YYYY-MM" — sem Date, sem fuso. */
export function nextMonthKey(mk: string): string {
  const [y, m] = mk.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Plano de contribuições AUTO pendentes: de max(mês de criação, mês seguinte ao
 * último AUTO) até nowMonthKey inclusive; cada mês contribui
 * min(mensal, max(0, meta − acumulado)) — a última é parcial pra fechar exato.
 * Aportes/resgates manuais entram via currentCents (saldo real no momento da geração).
 */
export function planAutoContributions(input: {
  createdAtMonthKey: string;
  lastAutoMonthKey: string | null;
  nowMonthKey: string;
  monthlyCents: number;
  targetCents: number;
  currentCents: number;
}): PlannedContribution[] {
  const { createdAtMonthKey, lastAutoMonthKey, nowMonthKey, monthlyCents, targetCents } = input;
  if (monthlyCents <= 0) return [];
  let cursor = lastAutoMonthKey ? nextMonthKey(lastAutoMonthKey) : createdAtMonthKey;
  if (cursor < createdAtMonthKey) cursor = createdAtMonthKey;
  const out: PlannedContribution[] = [];
  let acc = input.currentCents;
  while (cursor <= nowMonthKey) {
    const amountCents = Math.min(monthlyCents, Math.max(0, targetCents - acc));
    if (amountCents <= 0) break; // meta atingida — meses seguintes seriam 0
    out.push({ monthKey: cursor, amountCents });
    acc += amountCents;
    cursor = nextMonthKey(cursor);
  }
  return out;
}

export function summarizeSinkingFund(input: {
  targetCents: number;
  currentCents: number;
  monthlyCents: number;
}): { pct: number; faltamCents: number; status: SinkingFundStatus } {
  const pct = Math.min(100, Math.max(0, Math.round((input.currentCents / input.targetCents) * 100)));
  const faltamCents = Math.max(0, input.targetCents - input.currentCents);
  const status: SinkingFundStatus =
    input.currentCents >= input.targetCents ? "completa" : input.monthlyCents === 0 ? "pausada" : "em-andamento";
  return { pct, faltamCents, status };
}

/** Saldo da caixinha = signed-SUM do ledger (mesma regra do SQL da camada de dados). */
export function sumSinkingFundEntries(
  entries: Array<{ kind: "AUTO" | "CONTRIBUTION" | "WITHDRAWAL"; amountCents: number }>,
): number {
  return entries.reduce((s, e) => s + (e.kind === "WITHDRAWAL" ? -e.amountCents : e.amountCents), 0);
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/domain/sinkingFund.test.ts`
Expected: PASS (12 its).

- [ ] **Step 5: Gate completo**

Run: `npm test` + `npx tsc --noEmit` + `npm run build` → tudo verde.

- [ ] **Step 6: Commit**

```bash
git add lib/domain/sinkingFund.ts test/domain/sinkingFund.test.ts
git commit -m "feat(fase5): dominio puro de caixinhas (planAutoContributions + summarize + signed-sum)"
```

---

### Task 3: Validação + Actions — criar/editar/excluir/contribuir/resgatar

**Files:**
- Create: `lib/validation/sinkingFunds.ts`
- Create: `lib/actions/sinkingFunds.ts`
- Test: `test/actions/sinkingFunds.test.ts`

**Interfaces:**
- Consumes: `defineAction` (`lib/actions/defineAction.ts`), `sumSinkingFundEntries` (Task 2), delegates `db.sinkingFund`/`db.sinkingFundEntry` (Task 1).
- Produces (Task 7 chama com estes payloads; todas retornam `ActionResult<...>`):
  - `createSinkingFund({ name, targetCents, monthlyContributionCents, dueDate?, initialCents? })` → `SinkingFund`
  - `updateSinkingFund({ id, name?, targetCents?, monthlyContributionCents?, dueDate? })` (`dueDate: null` limpa) → `SinkingFund`
  - `deleteSinkingFund({ id })` → `{ id: string }`
  - `contributeSinkingFund({ id, amountCents })` → `SinkingFundEntry`
  - `withdrawSinkingFund({ id, amountCents })` → `SinkingFundEntry`

- [ ] **Step 1: Escrever os schemas zod**

Create `lib/validation/sinkingFunds.ts`:

```ts
import { z } from "zod";

export const createSinkingFundSchema = z.object({
  name: z.string().min(1).max(60),
  targetCents: z.number().int().positive(),
  monthlyContributionCents: z.number().int().min(0), // 0 = pausada
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  initialCents: z.number().int().min(0).optional(), // "já tenho X guardado"
});

export const updateSinkingFundSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60).optional(),
  targetCents: z.number().int().positive().optional(),
  monthlyContributionCents: z.number().int().min(0).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), // null = limpar
});

export const sinkingFundAmountSchema = z.object({
  id: z.string().min(1),
  amountCents: z.number().int().positive(),
}); // contribute/withdraw

export const deleteSinkingFundSchema = z.object({ id: z.string().min(1) });
```

- [ ] **Step 2: Escrever os testes das actions (falham)**

Create `test/actions/sinkingFunds.test.ts` (mock **só** de `../../lib/workspace`, padrão `test/actions/budgets.test.ts`):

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

import {
  createSinkingFund,
  updateSinkingFund,
  deleteSinkingFund,
  contributeSinkingFund,
  withdrawSinkingFund,
} from "../../lib/actions/sinkingFunds";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

function entriesOf(fundId: string) {
  return withWorkspace(WS_A, (db) => db.sinkingFundEntry.findMany({ where: { fundId } }));
}

describe("createSinkingFund", () => {
  it("cria sem initialCents -> 0 entries", async () => {
    const res = await createSinkingFund({ name: "IPVA", targetCents: 120000, monthlyContributionCents: 10000 });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.name).toBe("IPVA");
    expect(await entriesOf(res.data.id)).toHaveLength(0);
  });

  it("cria com initialCents -> entry CONTRIBUTION na mesma transação", async () => {
    const res = await createSinkingFund({
      name: "Seguro", targetCents: 200000, monthlyContributionCents: 5000,
      dueDate: "2027-03-10", initialCents: 30000,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    const entries = await entriesOf(res.data.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "CONTRIBUTION", amountCents: 30000, monthKey: null });
  });

  it("meta <= 0 barrada pelo zod", async () => {
    const res = await createSinkingFund({ name: "X", targetCents: 0, monthlyContributionCents: 0 });
    expect(res.ok).toBe(false);
  });
});

describe("contributeSinkingFund / withdrawSinkingFund", () => {
  it("aporte manual pode ultrapassar a meta", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0 });
    if (!f.ok) throw new Error("ok");
    const res = await contributeSinkingFund({ id: f.data.id, amountCents: 1500 });
    expect(res.ok).toBe(true);
  });

  it("resgate acima do saldo -> erro e saldo não muda", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0, initialCents: 500 });
    if (!f.ok) throw new Error("ok");
    const res = await withdrawSinkingFund({ id: f.data.id, amountCents: 600 });
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("era pra falhar");
    expect(res.error.message).toBe("Saldo insuficiente na caixinha");
    expect(await entriesOf(f.data.id)).toHaveLength(1); // só o depósito inicial
  });

  it("resgate válido cria WITHDRAWAL com monthKey null", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0, initialCents: 500 });
    if (!f.ok) throw new Error("ok");
    const res = await withdrawSinkingFund({ id: f.data.id, amountCents: 500 });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toMatchObject({ kind: "WITHDRAWAL", amountCents: 500, monthKey: null });
  });

  it("valor 0/negativo barrado pelo zod", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0 });
    if (!f.ok) throw new Error("ok");
    expect((await contributeSinkingFund({ id: f.data.id, amountCents: 0 })).ok).toBe(false);
  });
});

describe("updateSinkingFund", () => {
  it("mensal -> 0 pausa; campos undefined não tocam; dueDate null limpa", async () => {
    const f = await createSinkingFund({
      name: "F", targetCents: 1000, monthlyContributionCents: 100, dueDate: "2027-01-10",
    });
    if (!f.ok) throw new Error("ok");
    const res = await updateSinkingFund({ id: f.data.id, monthlyContributionCents: 0, dueDate: null });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.monthlyContributionCents).toBe(0);
    expect(res.data.dueDate).toBeNull();
    expect(res.data.name).toBe("F"); // não tocado
    expect(res.data.targetCents).toBe(1000); // não tocado
  });

  it("meta reduzida abaixo do saldo é permitida (caixinha fica completa)", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 100000, monthlyContributionCents: 0, initialCents: 5000 });
    if (!f.ok) throw new Error("ok");
    const res = await updateSinkingFund({ id: f.data.id, targetCents: 4000 });
    expect(res.ok).toBe(true);
  });
});

describe("deleteSinkingFund", () => {
  it("delete apaga entries via cascade", async () => {
    const f = await createSinkingFund({ name: "F", targetCents: 1000, monthlyContributionCents: 0, initialCents: 500 });
    if (!f.ok) throw new Error("ok");
    const res = await deleteSinkingFund({ id: f.data.id });
    expect(res.ok).toBe(true);
    expect(await entriesOf(f.data.id)).toHaveLength(0);
    const funds = await withWorkspace(WS_A, (db) => db.sinkingFund.findMany());
    expect(funds).toHaveLength(0);
  });
});

describe("cross-workspace", () => {
  it("caixinha de outro espaço -> ok:false (não vaza existência)", async () => {
    const fundB = await withWorkspace(WS_B, (db) =>
      db.sinkingFund.create({ data: { name: "B", targetCents: 1000, monthlyContributionCents: 0 } }));
    expect((await contributeSinkingFund({ id: fundB.id, amountCents: 100 })).ok).toBe(false);
    expect((await withdrawSinkingFund({ id: fundB.id, amountCents: 100 })).ok).toBe(false);
    expect((await updateSinkingFund({ id: fundB.id, name: "hack" })).ok).toBe(false);
    expect((await deleteSinkingFund({ id: fundB.id })).ok).toBe(false);
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/actions/sinkingFunds.test.ts`
Expected: FAIL — `Cannot find module '../../lib/actions/sinkingFunds'`.

- [ ] **Step 4: Implementar as actions**

Create `lib/actions/sinkingFunds.ts` (cada action roda dentro de UMA transação do `withWorkspace` do `defineAction` → create+entry atômicos):

```ts
"use server";
import { defineAction } from "./defineAction";
import {
  createSinkingFundSchema,
  updateSinkingFundSchema,
  sinkingFundAmountSchema,
  deleteSinkingFundSchema,
} from "../validation/sinkingFunds";
import { sumSinkingFundEntries } from "../domain/sinkingFund";

function spDate(ymd: string): Date {
  return new Date(ymd + "T12:00:00-03:00");
}

export const createSinkingFund = defineAction(createSinkingFundSchema, async (db, _ctx, input) => {
  const fund = await db.sinkingFund.create({
    data: {
      name: input.name,
      targetCents: input.targetCents,
      monthlyContributionCents: input.monthlyContributionCents,
      dueDate: input.dueDate ? spDate(input.dueDate) : null,
    },
  });
  if (input.initialCents != null && input.initialCents > 0) {
    await db.sinkingFundEntry.create({
      data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: input.initialCents, monthKey: null },
    });
  }
  return fund;
});

export const updateSinkingFund = defineAction(updateSinkingFundSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } }); // RLS escopa
  if (!f) throw new Error("Caixinha não encontrada");
  return db.sinkingFund.update({
    where: { id: input.id },
    data: {
      name: input.name ?? f.name,
      targetCents: input.targetCents ?? f.targetCents,
      monthlyContributionCents: input.monthlyContributionCents ?? f.monthlyContributionCents, // 0 pausa
      dueDate: input.dueDate === undefined ? f.dueDate : input.dueDate ? spDate(input.dueDate) : null,
    },
  });
});

export const deleteSinkingFund = defineAction(deleteSinkingFundSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } });
  if (!f) throw new Error("Caixinha não encontrada");
  await db.sinkingFund.delete({ where: { id: input.id } }); // entries somem via Cascade
  return { id: input.id };
});

export const contributeSinkingFund = defineAction(sinkingFundAmountSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } });
  if (!f) throw new Error("Caixinha não encontrada");
  // Aporte manual é livre — PODE ultrapassar a meta.
  return db.sinkingFundEntry.create({
    data: { fundId: f.id, kind: "CONTRIBUTION", amountCents: input.amountCents, monthKey: null },
  });
});

export const withdrawSinkingFund = defineAction(sinkingFundAmountSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } });
  if (!f) throw new Error("Caixinha não encontrada");
  const entries = await db.sinkingFundEntry.findMany({ where: { fundId: f.id } });
  if (input.amountCents > sumSinkingFundEntries(entries)) throw new Error("Saldo insuficiente na caixinha");
  return db.sinkingFundEntry.create({
    data: { fundId: f.id, kind: "WITHDRAWAL", amountCents: input.amountCents, monthKey: null },
  });
});
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/actions/sinkingFunds.test.ts`
Expected: PASS (11 its).

- [ ] **Step 6: Gate completo**

Run: `npm test` + `npx tsc --noEmit` + `npm run build` → tudo verde.

- [ ] **Step 7: Commit**

```bash
git add lib/validation/sinkingFunds.ts lib/actions/sinkingFunds.ts test/actions/sinkingFunds.test.ts
git commit -m "feat(fase5): actions de caixinhas (create/update/delete/contribute/withdraw)"
```

---

### Task 4: Camada de dados — saldo por SUM, reservado e extrato

**Files:**
- Create: `lib/data/sinkingFunds.ts`
- Test: `test/data/sinkingFunds.test.ts`

**Interfaces:**
- Consumes: `withWorkspace`/`ScopedPrismaClient` (`lib/tenant.ts`); tipos Prisma da Task 1.
- Produces (Tasks 5, 6, 7 usam exatamente estas assinaturas):
  - `type SinkingFundWithBalance = SinkingFund & { currentCents: number }`
  - `sinkingFundsWithBalanceWith(db: ScopedPrismaClient, workspaceId: string): Promise<SinkingFundWithBalance[]>` (núcleo)
  - `getSinkingFunds(workspaceId: string): Promise<SinkingFundWithBalance[]>` (wrapper RSC)
  - `reservedCentsWith(db: ScopedPrismaClient, workspaceId: string): Promise<number>` (núcleo)
  - `getSinkingFundEntries(workspaceId: string, fundId: string): Promise<SinkingFundEntry[]>` (wrapper RSC, desc)

- [ ] **Step 1: Escrever os testes (falham)**

Create `test/data/sinkingFunds.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { getSinkingFunds, reservedCentsWith, getSinkingFundEntries } from "../../lib/data/sinkingFunds";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function seedFund(ws: string, name: string, createdAt?: Date) {
  return withWorkspace(ws, (db) =>
    db.sinkingFund.create({
      data: { name, targetCents: 100000, monthlyContributionCents: 1000, ...(createdAt ? { createdAt } : {}) },
    }));
}

describe("getSinkingFunds (saldo por signed-SUM)", () => {
  it("AUTO e CONTRIBUTION somam, WITHDRAWAL subtrai; caixinha sem entries = 0; ordena por createdAt asc", async () => {
    const f1 = await seedFund(WS_A, "Primeira", new Date("2026-01-10T15:00:00Z"));
    const f2 = await seedFund(WS_A, "Segunda", new Date("2026-03-10T15:00:00Z"));
    await withWorkspace(WS_A, async (db) => {
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "AUTO", amountCents: 500, monthKey: "2026-01" } });
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "CONTRIBUTION", amountCents: 300 } });
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "WITHDRAWAL", amountCents: 200 } });
    });
    const funds = await getSinkingFunds(WS_A);
    expect(funds.map((f) => f.name)).toEqual(["Primeira", "Segunda"]);
    expect(funds[0].currentCents).toBe(600);
    expect(funds[1].currentCents).toBe(0);
  });

  it("não vaza entre workspaces", async () => {
    await seedFund(WS_B, "DoB");
    expect(await getSinkingFunds(WS_A)).toHaveLength(0);
  });
});

describe("reservedCentsWith", () => {
  it("soma os saldos de todas as caixinhas do espaço (e só dele)", async () => {
    const f1 = await seedFund(WS_A, "A1");
    const f2 = await seedFund(WS_A, "A2");
    const fb = await seedFund(WS_B, "B1");
    await withWorkspace(WS_A, async (db) => {
      await db.sinkingFundEntry.create({ data: { fundId: f1.id, kind: "CONTRIBUTION", amountCents: 1000 } });
      await db.sinkingFundEntry.create({ data: { fundId: f2.id, kind: "CONTRIBUTION", amountCents: 500 } });
      await db.sinkingFundEntry.create({ data: { fundId: f2.id, kind: "WITHDRAWAL", amountCents: 200 } });
    });
    await withWorkspace(WS_B, (db) =>
      db.sinkingFundEntry.create({ data: { fundId: fb.id, kind: "CONTRIBUTION", amountCents: 9999 } }));
    expect(await withWorkspace(WS_A, (db) => reservedCentsWith(db, WS_A))).toBe(1300);
    expect(await withWorkspace(WS_B, (db) => reservedCentsWith(db, WS_B))).toBe(9999);
  });

  it("espaço sem entries -> 0", async () => {
    expect(await withWorkspace(WS_A, (db) => reservedCentsWith(db, WS_A))).toBe(0);
  });
});

describe("getSinkingFundEntries", () => {
  it("extrato só do fund, mais recente primeiro", async () => {
    const f1 = await seedFund(WS_A, "F1");
    const f2 = await seedFund(WS_A, "F2");
    await withWorkspace(WS_A, async (db) => {
      await db.sinkingFundEntry.create({
        data: { fundId: f1.id, kind: "AUTO", amountCents: 100, monthKey: "2026-06", createdAt: new Date("2026-06-01T15:00:00Z") } });
      await db.sinkingFundEntry.create({
        data: { fundId: f1.id, kind: "CONTRIBUTION", amountCents: 200, createdAt: new Date("2026-07-01T15:00:00Z") } });
      await db.sinkingFundEntry.create({ data: { fundId: f2.id, kind: "CONTRIBUTION", amountCents: 999 } });
    });
    const entries = await getSinkingFundEntries(WS_A, f1.id);
    expect(entries.map((e) => e.amountCents)).toEqual([200, 100]); // desc
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/data/sinkingFunds.test.ts`
Expected: FAIL — `Cannot find module '../../lib/data/sinkingFunds'`.

- [ ] **Step 3: Implementar a camada de dados**

Create `lib/data/sinkingFunds.ts` (padrão de `lib/data/accounts.ts`: findMany + raw signed-SUM + merge; raw SQL SEMPRE com `workspaceId` explícito):

```ts
import "server-only";
import type { PrismaClient, SinkingFund, SinkingFundEntry } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";

export type SinkingFundWithBalance = SinkingFund & { currentCents: number };

// NÚCLEO: recebe o `db` JÁ escopado. Saldo = signed-SUM do ledger (fonte de verdade).
export async function sinkingFundsWithBalanceWith(
  db: ScopedPrismaClient,
  workspaceId: string,
): Promise<SinkingFundWithBalance[]> {
  const funds = await db.sinkingFund.findMany({ orderBy: { createdAt: "asc" } });
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT f.id AS "fundId",
           COALESCE(SUM(CASE WHEN e.kind = 'WITHDRAWAL' THEN -e."amountCents" ELSE e."amountCents" END), 0)::int AS "currentCents"
    FROM "SinkingFund" f
    LEFT JOIN "SinkingFundEntry" e ON e."fundId" = f.id AND e."workspaceId" = f."workspaceId"
    WHERE f."workspaceId" = ${workspaceId}
    GROUP BY f.id`) as Array<{ fundId: string; currentCents: number }>;
  const map = new Map(rows.map((r) => [r.fundId, Number(r.currentCents)]));
  return funds.map((f) => ({ ...f, currentCents: map.get(f.id) ?? 0 }));
}

// WRAPPER RSC (abre o próprio withWorkspace). NUNCA chamar de dentro de uma action.
export async function getSinkingFunds(workspaceId: string): Promise<SinkingFundWithBalance[]> {
  return withWorkspace(workspaceId, (db) => sinkingFundsWithBalanceWith(db, workspaceId));
}

// NÚCLEO: Σ saldo(f) do espaço — consumido pelo cálculo do disponível.
export async function reservedCentsWith(db: ScopedPrismaClient, workspaceId: string): Promise<number> {
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT COALESCE(SUM(CASE WHEN e.kind = 'WITHDRAWAL' THEN -e."amountCents" ELSE e."amountCents" END), 0)::int AS "reservedCents"
    FROM "SinkingFundEntry" e
    WHERE e."workspaceId" = ${workspaceId}`) as Array<{ reservedCents: number }>;
  return Number(rows[0]?.reservedCents ?? 0);
}

// WRAPPER RSC: extrato de uma caixinha (client escopado — RLS filtra o tenant; fundId filtra o fund).
export async function getSinkingFundEntries(workspaceId: string, fundId: string): Promise<SinkingFundEntry[]> {
  return withWorkspace(workspaceId, (db) =>
    db.sinkingFundEntry.findMany({ where: { fundId }, orderBy: { createdAt: "desc" } }),
  );
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/data/sinkingFunds.test.ts`
Expected: PASS (5 its).

- [ ] **Step 5: Gate completo**

Run: `npm test` + `npx tsc --noEmit` + `npm run build` → tudo verde.

- [ ] **Step 6: Commit**

```bash
git add lib/data/sinkingFunds.ts test/data/sinkingFunds.test.ts
git commit -m "feat(fase5): data layer de caixinhas (saldo por SUM, reservado, extrato)"
```

---

### Task 5: Disponível ajustado — `consolidado − faturasDevidas − reservado`

**Files:**
- Modify: `lib/data/cardInvoices.ts` (novo helper `invoiceDueCentsWith` após `cardDerivedWith`)
- Modify: `lib/data/accounts.ts:42-55` (`getConsolidatedBalance`)
- Modify: `lib/data/projection.ts:31-52` (`getBalanceWithForecast`)
- Test: `test/data/balance.test.ts` (novo it), `test/data/projection.test.ts` (it existente ampliado)

**Interfaces:**
- Consumes: `reservedCentsWith` (Task 4), `cardDerivedWith` (existente).
- Produces: `invoiceDueCentsWith(db: ScopedPrismaClient, workspaceId: string, accounts: Array<{ id: string; type: AccountType; closingDay: number | null; dueDay: number | null }>): Promise<number>` em `lib/data/cardInvoices.ts`; semântica nova de `disponivel` nos dois getters (consolidado, saldo por conta e projeção mensal NÃO mudam — caixinha é virtual).

- [ ] **Step 1: Escrever os testes (falham)**

Em `test/data/balance.test.ts`, adicionar dentro do `describe("saldo (data layer)")`:

```ts
  it("disponível desconta o reservado em caixinhas (consolidado não muda)", async () => {
    const { WS_A } = await seedTwoWorkspaces();
    await withWorkspace(WS_A, (db) => db.account.create({ data: { name: "C", type: "CHECKING", openingBalanceCents: 10000 } }));
    const fund = await withWorkspace(WS_A, (db) =>
      db.sinkingFund.create({ data: { name: "IPVA", targetCents: 100000, monthlyContributionCents: 0 } }));
    await withWorkspace(WS_A, (db) =>
      db.sinkingFundEntry.create({ data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: 1500 } }));
    expect(await getConsolidatedBalance(WS_A)).toEqual({ consolidado: 10000, disponivel: 8500 });
  });
```

Em `test/data/projection.test.ts`, no it `"previstoFimMes = consolidado + PENDING até o fim do mês atual"`, adicionar antes do `const r = await getBalanceWithForecast(WS_A);`:

```ts
    // caixinha com 10000 reservados -> disponível desconta; previsto/consolidado não mudam
    const fund = await withWorkspace(WS_A, (db) =>
      db.sinkingFund.create({ data: { name: "IPVA", targetCents: 100000, monthlyContributionCents: 0 } }));
    await withWorkspace(WS_A, (db) =>
      db.sinkingFundEntry.create({ data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: 10000 } }));
```

e depois dos expects existentes:

```ts
    expect(r.disponivel).toBe(90000); // 100000 − 0 faturas − 10000 reservado
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/data/balance.test.ts test/data/projection.test.ts`
Expected: FAIL — `disponivel` vem sem o desconto (8500 esperado vs 10000 recebido; 90000 esperado vs 100000).

- [ ] **Step 3: Extrair `invoiceDueCentsWith` em `lib/data/cardInvoices.ts`**

Trocar a linha de import de tipos no topo por:

```ts
import type { PrismaClient, InvoiceStatus, AccountType } from "@prisma/client";
```

Adicionar após a função `cardDerivedWith` (o bloco cards→derived→devido hoje duplicado em accounts/projection):

```ts
/** NÚCLEO: total devido de faturas do espaço (cartões com closing/due configurados). */
export async function invoiceDueCentsWith(
  db: ScopedPrismaClient,
  workspaceId: string,
  accounts: Array<{ id: string; type: AccountType; closingDay: number | null; dueDay: number | null }>,
): Promise<number> {
  const cards = accounts.flatMap((a) =>
    a.type === "CREDIT_CARD" && a.closingDay != null && a.dueDay != null
      ? [{ id: a.id, closingDay: a.closingDay, dueDay: a.dueDay }]
      : [],
  );
  const derived = await cardDerivedWith(db, workspaceId, cards);
  return [...derived.values()].reduce((s, d) => s + d.invoiceDueCents, 0);
}
```

- [ ] **Step 4: Atualizar `getConsolidatedBalance` em `lib/data/accounts.ts`**

Trocar o import `import { cardDerivedWith } from "./cardInvoices";` por:

```ts
import { invoiceDueCentsWith } from "./cardInvoices";
import { reservedCentsWith } from "./sinkingFunds";
```

Substituir a função inteira por:

```ts
export async function getConsolidatedBalance(workspaceId: string): Promise<{ consolidado: number; disponivel: number }> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = accounts.filter((a) => a.type !== "CREDIT_CARD").reduce((s, a) => s + a.balanceCents, 0);
    const devido = await invoiceDueCentsWith(db, workspaceId, accounts);
    const reservado = await reservedCentsWith(db, workspaceId);
    // disponivel = consolidado − faturasDevidas − reservadoEmCaixinhas (caixinha é virtual)
    return { consolidado, disponivel: consolidado - devido - reservado };
  });
}
```

- [ ] **Step 5: Atualizar `getBalanceWithForecast` em `lib/data/projection.ts`**

Trocar `import { cardDerivedWith } from "./cardInvoices";` por:

```ts
import { invoiceDueCentsWith } from "./cardInvoices";
import { reservedCentsWith } from "./sinkingFunds";
```

Substituir a função inteira por:

```ts
export async function getBalanceWithForecast(
  workspaceId: string,
): Promise<{ consolidado: number; disponivel: number; previstoFimMes: number }> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = accounts.filter((a) => a.type !== "CREDIT_CARD").reduce((s, a) => s + a.balanceCents, 0);
    const devido = await invoiceDueCentsWith(db, workspaceId, accounts);
    const reservado = await reservedCentsWith(db, workspaceId);
    const thisMonth = todayInSP().slice(0, 7);
    const pending = await db.transaction.findMany({ where: { status: "PENDING", account: { type: { not: "CREDIT_CARD" } } } });
    const upToMonthEnd = pending.reduce(
      (s, t) => (monthKeyOf(t.date) <= thisMonth ? s + signedAmountCents(t) : s),
      0,
    );
    return { consolidado, disponivel: consolidado - devido - reservado, previstoFimMes: consolidado + upToMonthEnd };
  });
}
```

(`getProjection`/`getCashflow`/etc. ficam intocados — projeção mensal não desconta caixinha.)

- [ ] **Step 6: Rodar e ver passar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/data`
Expected: PASS — inclusive os its antigos de `balance`/`projection`/`cardSegregation` (sem caixinhas, `reservado = 0` → comportamento idêntico).

- [ ] **Step 7: Gate completo**

Run: `npm test` + `npx tsc --noEmit` + `npm run build` → tudo verde.

- [ ] **Step 8: Commit**

```bash
git add lib/data/cardInvoices.ts lib/data/accounts.ts lib/data/projection.ts test/data/balance.test.ts test/data/projection.test.ts
git commit -m "feat(fase5): disponivel desconta caixinhas (consolidado - faturas - reservado) + helper invoiceDueCentsWith"
```

---

### Task 6: Motor — contribuição automática on-demand (idempotente)

**Files:**
- Create: `lib/sinkingFund/generate.ts`
- Test: `test/sinkingFund/generate.test.ts`

**Interfaces:**
- Consumes: `planAutoContributions` (Task 2), `sinkingFundsWithBalanceWith` (Task 4), `todayInSP` (`lib/validation/_shared.ts`).
- Produces (Tasks 7–8 chamam o wrapper no load das páginas RSC):
  - `ensureSinkingFundContributionsWith(db: ScopedPrismaClient, workspaceId: string): Promise<void>` (núcleo — pode ser chamado de dentro de outra transação)
  - `ensureSinkingFundContributions(workspaceId: string): Promise<void>` (wrapper RSC — NUNCA de dentro de action)

- [ ] **Step 1: Escrever os testes (falham)**

Create `test/sinkingFund/generate.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";
import { noonSP, addMonths } from "../../lib/domain/recurrence";
import { monthKeyOf } from "../../lib/domain/projection";
import { nextMonthKey } from "../../lib/domain/sinkingFund";
import { ensureSinkingFundContributions } from "../../lib/sinkingFund/generate";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

const nowMonth = () => todayInSP().slice(0, 7);

/** createdAt N meses atrás, dia 15 a meio-dia SP (longe de viradas de mês). */
function monthsAgoNoonSP(n: number): Date {
  const [y, m] = todayInSP().split("-").map(Number);
  return addMonths(noonSP(y, m, 15), -n);
}

function seedFund(ws: string, data: { name: string; targetCents: number; monthlyContributionCents: number; createdAt?: Date; initialCents?: number }) {
  return withWorkspace(ws, async (db) => {
    const fund = await db.sinkingFund.create({
      data: {
        name: data.name,
        targetCents: data.targetCents,
        monthlyContributionCents: data.monthlyContributionCents,
        ...(data.createdAt ? { createdAt: data.createdAt } : {}),
      },
    });
    if (data.initialCents) {
      await db.sinkingFundEntry.create({ data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: data.initialCents } });
    }
    return fund;
  });
}

function autosOf(ws: string, fundId: string) {
  return withWorkspace(ws, (db) =>
    db.sinkingFundEntry.findMany({ where: { fundId, kind: "AUTO" }, orderBy: { monthKey: "asc" } }));
}

describe("ensureSinkingFundContributions", () => {
  it("materializa N meses atrasados desde o mês de criação; rodar 2x não duplica", async () => {
    const created = monthsAgoNoonSP(2);
    const f = await seedFund(WS_A, { name: "IPVA", targetCents: 120000, monthlyContributionCents: 10000, createdAt: created });

    await ensureSinkingFundContributions(WS_A);
    const mk0 = monthKeyOf(created);
    let autos = await autosOf(WS_A, f.id);
    expect(autos.map((e) => e.monthKey)).toEqual([mk0, nextMonthKey(mk0), nowMonth()]);
    expect(autos.every((e) => e.amountCents === 10000)).toBe(true);

    await ensureSinkingFundContributions(WS_A); // idempotente (unique + skipDuplicates)
    autos = await autosOf(WS_A, f.id);
    expect(autos).toHaveLength(3);
  });

  it("para na meta com última parcial (meta 2500, mensal 1000 -> 1000/1000/500)", async () => {
    const f = await seedFund(WS_A, { name: "Cap", targetCents: 2500, monthlyContributionCents: 1000, createdAt: monthsAgoNoonSP(4) });
    await ensureSinkingFundContributions(WS_A);
    const autos = await autosOf(WS_A, f.id);
    expect(autos.map((e) => e.amountCents)).toEqual([1000, 1000, 500]);
    await ensureSinkingFundContributions(WS_A); // cheia — nada novo
    expect(await autosOf(WS_A, f.id)).toHaveLength(3);
  });

  it("gera para várias caixinhas; não gera p/ cheia nem pausada", async () => {
    const ativa = await seedFund(WS_A, { name: "Ativa", targetCents: 100000, monthlyContributionCents: 500 });
    const cheia = await seedFund(WS_A, { name: "Cheia", targetCents: 1000, monthlyContributionCents: 500, initialCents: 1000 });
    const pausada = await seedFund(WS_A, { name: "Pausada", targetCents: 100000, monthlyContributionCents: 0 });
    await ensureSinkingFundContributions(WS_A);
    expect(await autosOf(WS_A, ativa.id)).toHaveLength(1); // mês de criação conta
    expect(await autosOf(WS_A, cheia.id)).toHaveLength(0);
    expect(await autosOf(WS_A, pausada.id)).toHaveLength(0);
  });

  it("não vaza entre workspaces", async () => {
    const fb = await seedFund(WS_B, { name: "B", targetCents: 100000, monthlyContributionCents: 500 });
    await ensureSinkingFundContributions(WS_A); // roda no A — não pode tocar o B
    expect(await autosOf(WS_B, fb.id)).toHaveLength(0);
    await ensureSinkingFundContributions(WS_B);
    expect(await autosOf(WS_B, fb.id)).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/sinkingFund/generate.test.ts`
Expected: FAIL — `Cannot find module '../../lib/sinkingFund/generate'`.

- [ ] **Step 3: Implementar o motor**

Create `lib/sinkingFund/generate.ts`:

```ts
import type { PrismaClient } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import { planAutoContributions } from "../domain/sinkingFund";
import { sinkingFundsWithBalanceWith } from "../data/sinkingFunds";

/** "YYYY-MM" da data no fuso SP (createdAt é timestamp real, não meio-dia SP — precisa do Intl). */
function monthKeySP(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d).slice(0, 7);
}

/**
 * NÚCLEO: materializa as contribuições AUTO pendentes de todas as caixinhas do espaço.
 * Idempotente: @@unique([fundId, monthKey]) + createMany({ skipDuplicates }) —
 * dois loads concorrentes não duplicam mês. Recebe `db` JÁ escopado; não abre transação.
 */
export async function ensureSinkingFundContributionsWith(db: ScopedPrismaClient, workspaceId: string): Promise<void> {
  const funds = await sinkingFundsWithBalanceWith(db, workspaceId);
  if (funds.length === 0) return;
  // Último monthKey AUTO por caixinha (MAX lexicográfico funciona p/ "YYYY-MM").
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT e."fundId", MAX(e."monthKey") AS "lastAutoMonthKey"
    FROM "SinkingFundEntry" e
    WHERE e."workspaceId" = ${workspaceId} AND e.kind = 'AUTO'
    GROUP BY e."fundId"`) as Array<{ fundId: string; lastAutoMonthKey: string | null }>;
  const lastByFund = new Map(rows.map((r) => [r.fundId, r.lastAutoMonthKey]));
  const nowMonthKey = todayInSP().slice(0, 7);
  const data = funds.flatMap((f) =>
    planAutoContributions({
      createdAtMonthKey: monthKeySP(f.createdAt),
      lastAutoMonthKey: lastByFund.get(f.id) ?? null,
      nowMonthKey,
      monthlyCents: f.monthlyContributionCents,
      targetCents: f.targetCents,
      currentCents: f.currentCents,
    }).map((p) => ({ fundId: f.id, kind: "AUTO" as const, amountCents: p.amountCents, monthKey: p.monthKey })),
  );
  if (data.length) await db.sinkingFundEntry.createMany({ data, skipDuplicates: true });
}

/** WRAPPER RSC: abre o próprio withWorkspace (precedente = generateDueOccurrences). NUNCA de dentro de action. */
export async function ensureSinkingFundContributions(workspaceId: string): Promise<void> {
  await withWorkspace(workspaceId, (db) => ensureSinkingFundContributionsWith(db, workspaceId));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/sinkingFund/generate.test.ts`
Expected: PASS (4 its).

- [ ] **Step 5: Gate completo**

Run: `npm test` + `npx tsc --noEmit` + `npm run build` → tudo verde.

- [ ] **Step 6: Commit**

```bash
git add lib/sinkingFund/generate.ts test/sinkingFund/generate.test.ts
git commit -m "feat(fase5): motor de contribuicao automatica on-demand (idempotente via unique+skipDuplicates)"
```

---

### Task 7: Tela Caixinhas — cards, sheet, contribuir/resgatar, extrato

**Files:**
- Create: `components/SinkingFundManager.tsx`
- Create: `app/(app)/mais/caixinhas/page.tsx`
- Modify: `app/(app)/mais/espacos/page.tsx:36-38` (link novo)
- Test: `test/ui/sinkingFundManager.test.tsx`

**Interfaces:**
- Consumes: actions da Task 3 (payloads exatos), `getSinkingFunds`/`getSinkingFundEntries`/`type SinkingFundWithBalance` (Task 4, `import type` — safe em client), `ensureSinkingFundContributions` (Task 6), `summarizeSinkingFund` (Task 2), `formatCents`/`reaisToCents`/`centsToReais` (`lib/money.ts`).
- Produces: `SinkingFundManager({ funds: SinkingFundWithBalance[]; entriesByFund: Record<string, SinkingFundEntry[]> })`; rota `/mais/caixinhas`.

- [ ] **Step 1: Escrever os testes de UI (falham)**

Create `test/ui/sinkingFundManager.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import type { SinkingFundEntry } from "@prisma/client";
import { formatCents } from "@/lib/money";

vi.mock("@/lib/actions/sinkingFunds", () => ({
  createSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  updateSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  deleteSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  contributeSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  withdrawSinkingFund: vi.fn(async () => ({
    ok: false,
    error: { code: "ERROR", message: "Saldo insuficiente na caixinha" },
  })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { SinkingFundManager } from "@/components/SinkingFundManager";

afterEach(() => cleanup());

const FUND = {
  id: "f1", workspaceId: "w1", name: "IPVA", targetCents: 120000,
  monthlyContributionCents: 10000, dueDate: null, createdAt: new Date("2026-07-01T15:00:00Z"),
  currentCents: 20000,
};

const ENTRIES: SinkingFundEntry[] = [
  { id: "e1", workspaceId: "w1", fundId: "f1", kind: "AUTO", amountCents: 10000, monthKey: "2026-07", createdAt: new Date("2026-07-08T15:00:00Z") },
  { id: "e2", workspaceId: "w1", fundId: "f1", kind: "CONTRIBUTION", amountCents: 13000, monthKey: null, createdAt: new Date("2026-07-05T15:00:00Z") },
  { id: "e3", workspaceId: "w1", fundId: "f1", kind: "WITHDRAWAL", amountCents: 3000, monthKey: null, createdAt: new Date("2026-07-06T15:00:00Z") },
];

describe("SinkingFundManager", () => {
  it("cria caixinha com os centavos certos a partir dos valores em reais", async () => {
    const { createSinkingFund } = await import("@/lib/actions/sinkingFunds");
    render(<SinkingFundManager funds={[]} entriesByFund={{}} />);
    fireEvent.click(screen.getByRole("button", { name: "+ Nova caixinha" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "IPVA" } });
    fireEvent.change(screen.getByLabelText("Meta (R$)"), { target: { value: "1.200,00" } });
    fireEvent.change(screen.getByLabelText("Contribuição mensal (R$) — 0 pausa"), { target: { value: "100,00" } });
    fireEvent.change(screen.getByLabelText("Já tenho guardado (R$, opcional)"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar caixinha" }));
    await waitFor(() => {
      expect(createSinkingFund).toHaveBeenCalledWith({
        name: "IPVA", targetCents: 120000, monthlyContributionCents: 10000,
        dueDate: undefined, initialCents: 5000,
      });
    });
  });

  it("resgate acima do saldo exibe o erro da action em role=alert", async () => {
    const { withdrawSinkingFund } = await import("@/lib/actions/sinkingFunds");
    render(<SinkingFundManager funds={[FUND]} entriesByFund={{ f1: [] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Resgatar" }));
    fireEvent.change(screen.getByLabelText("Valor do resgate"), { target: { value: "999" } });
    fireEvent.click(screen.getByRole("button", { name: "Resgatar" })); // botão de confirmar (o toggle sumiu)
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Saldo insuficiente na caixinha");
    });
    expect(withdrawSinkingFund).toHaveBeenCalledWith({ id: "f1", amountCents: 99900 });
  });

  it("extrato renderiza os 3 kinds com rótulos e datas certas (AUTO mostra o mês de competência)", () => {
    render(<SinkingFundManager funds={[FUND]} entriesByFund={{ f1: ENTRIES }} />);
    fireEvent.click(screen.getByRole("button", { name: "Extrato de IPVA" }));
    expect(screen.getByText("Automática")).toBeInTheDocument();
    expect(screen.getByText("jul/2026")).toBeInTheDocument(); // monthKey, não createdAt
    expect(screen.getByText("Aporte")).toBeInTheDocument();
    expect(screen.getByText("Resgate")).toBeInTheDocument();
    // formatCents emite NBSP (U+00A0); o normalizer da Testing Library colapsa
    // o whitespace do ELEMENTO mas não da string esperada — normalizar a esperada.
    const nbsp = (s: string) => s.replace(/ /g, " ");
    expect(screen.getByText(nbsp(`+${formatCents(10000)}`))).toBeInTheDocument();
    expect(screen.getByText(nbsp(`−${formatCents(3000)}`))).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/ui/sinkingFundManager.test.tsx`
Expected: FAIL — `Cannot find module '@/components/SinkingFundManager'`.

- [ ] **Step 3: Implementar o componente**

Create `components/SinkingFundManager.tsx` (padrões do app: `RecurringManager` p/ botões type="button" + `confirm()`; `AccountFormSheet` p/ overlay+sheet; `import type` de módulo `server-only` é apagado no compile — precedente `BudgetManager`):

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SinkingFundEntry } from "@prisma/client";
import type { SinkingFundWithBalance } from "@/lib/data/sinkingFunds";
import { formatCents, reaisToCents, centsToReais } from "@/lib/money";
import { summarizeSinkingFund } from "@/lib/domain/sinkingFund";
import {
  createSinkingFund,
  updateSinkingFund,
  deleteSinkingFund,
  contributeSinkingFund,
  withdrawSinkingFund,
} from "@/lib/actions/sinkingFunds";

interface Props {
  funds: SinkingFundWithBalance[];
  entriesByFund: Record<string, SinkingFundEntry[]>;
}

const KIND_LABEL: Record<SinkingFundEntry["kind"], string> = {
  AUTO: "Automática",
  CONTRIBUTION: "Aporte",
  WITHDRAWAL: "Resgate",
};

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-07" -> "jul/2026" (mês de competência da AUTO — não o createdAt da materialização). */
function monthKeyLabel(mk: string): string {
  const [y, m] = mk.split("-").map(Number);
  return `${MESES[m - 1]}/${y}`;
}

function dayMonthSP(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(d));
}

function fullDateSP(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(d));
}

/** Date -> "YYYY-MM-DD" no fuso SP (preencher <input type="date"> na edição). */
function isoDaySP(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(d));
}

export function SinkingFundManager({ funds, entriesByFund }: Props) {
  const router = useRouter();
  const [sheet, setSheet] = useState<{ mode: "create" } | { mode: "edit"; fund: SinkingFundWithBalance } | null>(null);
  const [extratoId, setExtratoId] = useState<string | null>(null);
  const [move, setMove] = useState<{ fundId: string; kind: "contribute" | "withdraw" } | null>(null);
  const [moveValue, setMoveValue] = useState("");
  const [moveError, setMoveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitMove() {
    if (!move) return;
    setBusy(true);
    setMoveError(null);
    const action = move.kind === "contribute" ? contributeSinkingFund : withdrawSinkingFund;
    const res = await action({ id: move.fundId, amountCents: reaisToCents(moveValue) });
    setBusy(false);
    if (!res.ok) {
      setMoveError(res.error.message);
      return;
    }
    setMove(null);
    setMoveValue("");
    router.refresh();
  }

  async function remove(fund: SinkingFundWithBalance) {
    if (!confirm(`Excluir a caixinha "${fund.name}"? O extrato some e a reserva volta pro disponível.`)) return;
    const res = await deleteSinkingFund({ id: fund.id });
    if (!res.ok) { alert(res.error.message); return; }
    router.refresh();
  }

  const extratoFund = funds.find((f) => f.id === extratoId) ?? null;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setSheet({ mode: "create" })}
        className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white"
      >
        + Nova caixinha
      </button>

      {funds.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white px-4 py-8 text-center text-sm text-gray-500">
          Crie sua primeira caixinha para reservar dinheiro para custos como IPVA e seguro.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {funds.map((f) => {
            const s = summarizeSinkingFund({
              targetCents: f.targetCents,
              currentCents: f.currentCents,
              monthlyCents: f.monthlyContributionCents,
            });
            const isMoving = move?.fundId === f.id;
            return (
              <li key={f.id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <button type="button" onClick={() => setExtratoId(f.id)} aria-label={`Extrato de ${f.name}`} className="block w-full text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-gray-900">{f.name}</span>
                    {s.status !== "em-andamento" && (
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${s.status === "completa" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                        {s.status}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full bg-blue-600" style={{ width: `${s.pct}%` }} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-gray-500">
                    <span className="tabular-nums">{formatCents(f.currentCents)} / {formatCents(f.targetCents)}</span>
                    <span className="tabular-nums">
                      {formatCents(f.monthlyContributionCents)}/mês{f.dueDate ? ` · até ${fullDateSP(f.dueDate)}` : ""}
                    </span>
                  </div>
                </button>

                {isMoving && move ? (
                  <div className="mt-3 space-y-2">
                    {moveError && (
                      <p role="alert" aria-live="polite" className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">{moveError}</p>
                    )}
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-500">R$</span>
                        <input
                          inputMode="decimal"
                          aria-label={`Valor do ${move.kind === "contribute" ? "aporte" : "resgate"}`}
                          value={moveValue}
                          onChange={(e) => setMoveValue(e.target.value)}
                          placeholder="0,00"
                          className="w-full rounded-lg border border-gray-300 py-1.5 pl-8 pr-2 text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={submitMove}
                        disabled={busy}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {busy ? "…" : move.kind === "contribute" ? "Aportar" : "Resgatar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setMove(null); setMoveValue(""); setMoveError(null); }}
                        className="text-xs text-gray-500"
                      >
                        cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-4 text-xs">
                    <button type="button" className="font-semibold text-blue-600"
                      onClick={() => { setMove({ fundId: f.id, kind: "contribute" }); setMoveValue(""); setMoveError(null); }}>
                      Contribuir
                    </button>
                    <button type="button" className="font-semibold text-blue-600"
                      onClick={() => { setMove({ fundId: f.id, kind: "withdraw" }); setMoveValue(""); setMoveError(null); }}>
                      Resgatar
                    </button>
                    <span className="flex-1" />
                    <button type="button" className="text-gray-500 underline" onClick={() => setSheet({ mode: "edit", fund: f })}>
                      editar
                    </button>
                    <button type="button" className="text-red-600 underline" aria-label={`Excluir ${f.name}`} onClick={() => remove(f)}>
                      excluir
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {sheet && (
        <SinkingFundFormSheet key={sheet.mode === "edit" ? sheet.fund.id : "create"} sheet={sheet} onClose={() => setSheet(null)} />
      )}

      {extratoFund && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setExtratoId(null)} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Extrato de ${extratoFund.name}`}
            className="fixed bottom-0 left-0 right-0 z-50 max-h-[70vh] overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Extrato — {extratoFund.name}</h2>
              <button type="button" onClick={() => setExtratoId(null)} className="text-sm text-gray-500" aria-label="Fechar extrato">
                fechar
              </button>
            </div>
            {(entriesByFund[extratoFund.id] ?? []).length === 0 ? (
              <p className="text-sm text-gray-500">Nenhuma movimentação ainda.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {(entriesByFund[extratoFund.id] ?? []).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-16 shrink-0 text-xs text-gray-500">
                      {e.kind === "AUTO" && e.monthKey ? monthKeyLabel(e.monthKey) : dayMonthSP(e.createdAt)}
                    </span>
                    <span className="flex-1">{KIND_LABEL[e.kind]}</span>
                    <span className={`font-semibold tabular-nums ${e.kind === "WITHDRAWAL" ? "text-red-600" : "text-emerald-600"}`}>
                      {e.kind === "WITHDRAWAL" ? "−" : "+"}{formatCents(e.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SinkingFundFormSheet({
  sheet,
  onClose,
}: {
  sheet: { mode: "create" } | { mode: "edit"; fund: SinkingFundWithBalance };
  onClose: () => void;
}) {
  const router = useRouter();
  const isEdit = sheet.mode === "edit";
  const fund = isEdit ? sheet.fund : null;

  const [name, setName] = useState(fund?.name ?? "");
  const [target, setTarget] = useState(fund ? centsToReais(fund.targetCents) : "");
  const [monthly, setMonthly] = useState(fund ? centsToReais(fund.monthlyContributionCents) : "");
  const [dueDate, setDueDate] = useState(fund?.dueDate ? isoDaySP(fund.dueDate) : "");
  const [initial, setInitial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const res = isEdit && fund
      ? await updateSinkingFund({
          id: fund.id,
          name: name.trim(),
          targetCents: reaisToCents(target),
          monthlyContributionCents: reaisToCents(monthly), // 0 pausa a automática
          dueDate: dueDate || null,
        })
      : await createSinkingFund({
          name: name.trim(),
          targetCents: reaisToCents(target),
          monthlyContributionCents: reaisToCents(monthly),
          dueDate: dueDate || undefined,
          initialCents: initial ? reaisToCents(initial) : undefined,
        });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Editar caixinha" : "Nova caixinha"}
        className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl bg-white p-6 shadow-xl"
      >
        <h2 className="mb-4 text-lg font-semibold">{isEdit ? "Editar caixinha" : "Nova caixinha"}</h2>
        {error && (
          <p role="alert" aria-live="polite" className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}
        <div className="flex flex-col gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-700">Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: IPVA"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-700">Meta (R$)</span>
            <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="1.200,00"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-700">Contribuição mensal (R$) — 0 pausa</span>
            <input inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="100,00"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-700">Data-alvo (opcional)</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          </label>
          {!isEdit && (
            <label className="text-sm">
              <span className="mb-1 block font-medium text-gray-700">Já tenho guardado (R$, opcional)</span>
              <input inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="0,00"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
            </label>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="mt-1 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Salvando…" : isEdit ? "Salvar alterações" : "Criar caixinha"}
          </button>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 4: Rodar os testes de UI e ver passar**

Run: `npx cross-env TESTCONTAINERS_RYUK_DISABLED=true vitest run test/ui/sinkingFundManager.test.tsx`
Expected: PASS (3 its).

- [ ] **Step 5: Criar a página RSC e o link no hub**

Create `app/(app)/mais/caixinhas/page.tsx`:

```tsx
import { requireWorkspace } from "@/lib/workspace";
import { ensureSinkingFundContributions } from "@/lib/sinkingFund/generate";
import { getSinkingFunds, getSinkingFundEntries } from "@/lib/data/sinkingFunds";
import { SinkingFundManager } from "@/components/SinkingFundManager";

export default async function CaixinhasPage() {
  const ctx = await requireWorkspace();
  await ensureSinkingFundContributions(ctx.workspaceId); // materializa AUTO pendentes no load
  const funds = await getSinkingFunds(ctx.workspaceId);
  const entriesByFund = Object.fromEntries(
    await Promise.all(
      funds.map(async (f) => [f.id, await getSinkingFundEntries(ctx.workspaceId, f.id)] as const),
    ),
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">Caixinhas</h1>
      <SinkingFundManager funds={funds} entriesByFund={entriesByFund} />
    </div>
  );
}
```

Em `app/(app)/mais/espacos/page.tsx`, adicionar depois do link de Orçamento:

```tsx
          <Link href="/mais/caixinhas" className="text-sm text-blue-600 underline">
            Caixinhas
          </Link>
```

- [ ] **Step 6: Gate completo**

Run: `npm test` + `npx tsc --noEmit` + `npm run build` → tudo verde (build compila a rota nova).

- [ ] **Step 7: Commit**

```bash
git add components/SinkingFundManager.tsx "app/(app)/mais/caixinhas/page.tsx" "app/(app)/mais/espacos/page.tsx" test/ui/sinkingFundManager.test.tsx
git commit -m "feat(fase5): tela Caixinhas (cards, sheet criar/editar, contribuir/resgatar, extrato)"
```

---

### Task 8: Dashboard + smoke checklist — fecha a fase

**Files:**
- Modify: `app/(app)/dashboard/page.tsx` (import + chamada do motor)
- Modify: `components/BalanceCard.tsx:19-22` (sublabel)
- Modify: `README.md` (nova seção após "Smoke test (Fase 4 — Orçamento)")

**Interfaces:**
- Consumes: `ensureSinkingFundContributions` (Task 6). `BalanceCard` continua recebendo `disponivel` (a semântica nova vem da Task 5 — nenhum widget novo).

- [ ] **Step 1: Ligar o motor no dashboard**

Em `app/(app)/dashboard/page.tsx`, adicionar o import:

```tsx
import { ensureSinkingFundContributions } from "@/lib/sinkingFund/generate";
```

e logo após `await matureCardInvoices(ctx.workspaceId);`:

```tsx
  await ensureSinkingFundContributions(ctx.workspaceId);
```

- [ ] **Step 2: Sublabel do disponível**

Em `components/BalanceCard.tsx`, substituir o bloco:

```tsx
        <div>
          <p className="text-xs font-medium text-blue-200">Disponível</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums">{formatCents(disponivel)}</p>
        </div>
```

por:

```tsx
        <div>
          <p className="text-xs font-medium text-blue-200">Disponível</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums">{formatCents(disponivel)}</p>
          <p className="mt-0.5 text-[10px] text-blue-200/80">após faturas e caixinhas</p>
        </div>
```

- [ ] **Step 3: Checklist de smoke no README**

Em `README.md`, adicionar após a seção "Smoke test (Fase 4 — Orçamento)":

```markdown
## Smoke test (Fase 5 — Caixinhas)

> App rodando com Docker/Postgres no ar e login feito.

- [ ] Em Mais → Caixinhas, criar caixinha (ex: IPVA, meta R$ 1.200, mensal R$ 100) → a contribuição do mês entra sozinha no extrato e o "Disponível" do dashboard desconta (sublabel "após faturas e caixinhas").
- [ ] Aporte manual ("Contribuir") soma no saldo da caixinha e reduz mais o disponível.
- [ ] Resgatar acima do saldo é bloqueado ("Saldo insuficiente na caixinha").
- [ ] Resgate válido reduz o saldo da caixinha e o disponível sobe de volta.
- [ ] Tap no card abre o extrato com rótulos certos (Automática / Aporte / Resgate); a Automática mostra o mês de competência (ex: jul/2026).
- [ ] Editar mensal para R$ 0 pausa (badge "pausada"); nenhum mês novo entra.
- [ ] Excluir caixinha (com confirmação) devolve o disponível.
- [ ] Saldo consolidado e projeção NÃO mudam com caixinhas (reserva é virtual).
```

- [ ] **Step 4: Gate final da fase**

Run: `npm test` → suite toda verde (169 antigos + novos). Run: `npx tsc --noEmit` → 0 erros. Run: `npm run build` → build ok.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/dashboard/page.tsx" components/BalanceCard.tsx README.md
git commit -m "feat(fase5): dashboard materializa caixinhas + sublabel do disponivel + smoke checklist"
```

---

## Cobertura spec → tasks (self-review)

| Spec | Task |
|---|---|
| Migration (enum, tabela, RLS, ALTER, tenant 7→8) | 1 |
| Domínio `planAutoContributions`/`summarizeSinkingFund`/`nextMonthKey` | 2 |
| Validação zod (4 schemas) | 3 |
| 5 actions + erros exatos + cross-WS | 3 |
| Data layer (saldo SUM, `reservedCentsWith`, extrato) | 4 |
| `invoiceDueCentsWith` + disponível ajustado nos 2 getters | 5 |
| Motor on-demand idempotente + wrapper RSC | 6 |
| Tela Caixinhas + manager + link no hub | 7 |
| Dashboard (motor + sublabel) + smoke README | 8 |
| Testes: domínio/motor/actions/dados/isolamento/UI | 2/6/3/4+5/1/7 |
| Deferidos (resgate+despesa, hint dueDate, estorno, dialog global) | fora do escopo, documentados na spec |
