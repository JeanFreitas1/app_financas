# Fase 3 — Cartão de Crédito — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o cartão de crédito completo (criar conta de cartão, despesa caindo na fatura certa, parcelamento, fechar/pagar fatura, devido segregado do consolidado, próximas faturas no dashboard) + um bundle de polish minor deferido da Fase 2.

**Architecture:** Espelha o padrão travado das Fases 1-2: domínio puro (`lib/domain/*`) → núcleo `*With(db, ws)` (recebe `db` já escopado, não abre transação) → action via `defineAction` (zod → `withWorkspace` → `ActionResult`) → `lib/data/*` (`server-only`, wrapper abre `withWorkspace` só p/ RSC) → UI. Faturas são geradas/maturadas **on-demand no render**, idempotentes via `@@unique([accountId, month])` + `upsert`. Nenhuma migration: o schema já tem `Account.creditLimitCents/closingDay/dueDay`, `AccountType.CREDIT_CARD`, `CardInvoice`, `Transaction.cardInvoiceId/installment*`, e `CardInvoice` já está sob RLS FORCE.

**Tech Stack:** Next.js 15.5.19 (App Router, Server Actions), React 19.2.7, Prisma 6.19.3, Postgres 16 (RLS FORCE), Auth.js v5, Tailwind v4, TanStack Query 5, Recharts 3, Vitest 3 + `@testcontainers/postgresql`, zod 4.4.3.

## Global Constraints

- **Dinheiro sempre em centavos inteiros (`Int`).** Nunca float no domínio/actions. Conversão reais↔centavos só na borda da UI.
- **Datas a meio-dia SP** (`noonSP(y,m,d)` = `15:00 UTC`; `todayInSP()`). Roteamento de fatura e dias pro fechamento/vencimento usam essa convenção. Clamp de dia 29-31 via `lastDayOfMonth`.
- **`$queryRaw` fura a tenant extension** → todo SQL bruto leva `workspaceId` **explícito** no `WHERE`. Cast `db as unknown as PrismaClient`, **nunca** `any`.
- **ESLint `no-explicit-any` é ERRO no build.** Proibido `any`. Use casts tipados como o código existente.
- **Gate de toda task de código: `npm test` + `npm run build` + `npx tsc --noEmit`** (os três). O esbuild do Vitest stripa tipos sem checar — `npm test` sozinho não pega erro de tipo nem `any`.
- **Status da transação de cartão = sempre `CLEARED`.** A regra `data>hoje→PENDING` é só pra conta líquida.
- **Versões pinadas exatas** (sem caret). Não adicionar dependências.
- **Multi-tenant:** by-id ops (`findUnique`/`update`/`delete`) e `upsert` dependem da RLS dentro de `withWorkspace`. Nunca passar `workspaceId` manualmente em `create`/`createMany`/`upsert.create` (a extension injeta). `createMany`/`upsert` de models tenant já tipados em `lib/tenant.ts` (`RelaxCreate`).

**Comando de teste único:** `npm test -- <caminho>` (filtra por arquivo; o testcontainer Postgres sobe sempre via `test/global-setup.ts`, mesmo pra teste de domínio). Para um teste específico: `npm test -- <caminho> -t "<trecho do nome>"`.

---

## PARTE A — Bundle de polish (independente, warm-up)

### Task 1: Helpers reais↔centavos em `lib/money.ts`

**Files:**
- Modify: `lib/money.ts`
- Test: `test/ui/money.test.ts`

**Interfaces:**
- Consumes: nada novo.
- Produces: `reaisToCents(input: string): number`, `centsToReais(cents: number): string`. NÃO altera `parseBRLToCents` nem `formatCents` (contratos testados/usados).

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar ao `test/ui/money.test.ts` (manter o `describe("money", ...)` existente; adicionar os casos abaixo dentro dele, e o import):

```ts
import { describe, it, expect } from "vitest";
import { parseBRLToCents, formatCents, reaisToCents, centsToReais } from "../../lib/money";
describe("money", () => {
  it("digita como centavos", () => { expect(parseBRLToCents("1234")).toBe(1234); expect(parseBRLToCents("12,5")).toBe(125); });
  it("formata centavos em BRL", () => { expect(formatCents(123456)).toContain("1.234,56"); });

  it("reaisToCents: interpreta reais em pt-BR", () => {
    expect(reaisToCents("215")).toBe(21500);
    expect(reaisToCents("215,00")).toBe(21500);
    expect(reaisToCents("1.234,56")).toBe(123456);
    expect(reaisToCents("1234,5")).toBe(123450);
    expect(reaisToCents("R$ 10,00")).toBe(1000);
    expect(reaisToCents("")).toBe(0);
    expect(reaisToCents("abc")).toBe(0);
  });
  it("centsToReais: formata sem símbolo", () => {
    expect(centsToReais(21500)).toBe("215,00");
    expect(centsToReais(7)).toBe("0,07");
    expect(centsToReais(123456)).toBe("1234,56");
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/ui/money.test.ts`
Expected: FAIL — `reaisToCents`/`centsToReais` não existem (erro de import).

- [ ] **Step 3: Implementar**

Acrescentar ao final de `lib/money.ts`:

```ts
/** Reais (pt-BR: ponto=milhar, vírgula=decimal) → centavos inteiros. "1.234,56" → 123456. */
export function reaisToCents(input: string): number {
  const cleaned = input.trim().replace(/[^\d,.-]/g, "");
  if (!cleaned) return 0;
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const value = Number.parseFloat(normalized);
  if (Number.isNaN(value)) return 0;
  return Math.round(value * 100);
}

/** Centavos → reais sem símbolo, p/ preencher inputs editáveis. 21500 → "215,00". */
export function centsToReais(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/ui/money.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/money.ts test/ui/money.test.ts
git commit -m "feat(fase3): helpers reaisToCents/centsToReais (polish)"
```

---

### Task 2: `ConfirmBanner` — entrada em reais + remover prop morta `workspaceId`

**Files:**
- Modify: `components/ConfirmBanner.tsx`
- Modify: `app/(app)/lancamentos/page.tsx` (caller)
- Modify: `app/(app)/dashboard/page.tsx` (caller)

**Interfaces:**
- Consumes: `centsToReais`, `reaisToCents` (Task 1).
- Produces: `ConfirmBanner` com `Props = { items: Item[] }` (sem `workspaceId`).

- [ ] **Step 1: Editar `components/ConfirmBanner.tsx`**

Trocar o import de money (linha 6) e remover `workspaceId` da interface `Props`, e ajustar display/parse do input de estimativa:

```tsx
import { formatCents, centsToReais, reaisToCents } from "@/lib/money";
```

Interface `Props` (era `{ items: Item[]; workspaceId: string }`):

```tsx
interface Props {
  items: Item[];
}
```

No `confirm()`, trocar o parse (linha 37):

```tsx
    const finalAmountCents = item.isEstimate && raw ? reaisToCents(raw) : undefined;
```

No input de estimativa (linha 65), trocar `defaultValue`:

```tsx
                  defaultValue={centsToReais(it.amountCents)}
```

(A assinatura `export function ConfirmBanner({ items }: Props)` já desestrutura só `items` — não muda.)

- [ ] **Step 2: Atualizar caller `app/(app)/lancamentos/page.tsx`**

Trocar a linha 44:

```tsx
      <ConfirmBanner items={pending} />
```

- [ ] **Step 3: Atualizar caller `app/(app)/dashboard/page.tsx`**

Trocar a linha 31:

```tsx
      <ConfirmBanner items={pending} />
```

- [ ] **Step 4: Verificar tipos e build**

Run: `npx tsc --noEmit`
Expected: sem erros (a prop `workspaceId` removida não é mais passada em nenhum lugar).

Run: `npm run build`
Expected: build OK (sem warning de prop não usada).

- [ ] **Step 5: Commit**

```bash
git add components/ConfirmBanner.tsx app/(app)/lancamentos/page.tsx app/(app)/dashboard/page.tsx
git commit -m "feat(fase3): ConfirmBanner em reais + remove prop workspaceId morta (polish)"
```

---

### Task 3: `RecurringManager` — valor em reais + `aria-label` por-regra no excluir

**Files:**
- Modify: `components/RecurringManager.tsx`

**Interfaces:**
- Consumes: `reaisToCents` (Task 1).
- Produces: nada novo (mesma API do componente).

- [ ] **Step 1: Editar import (linha 6)**

```tsx
import { formatCents, reaisToCents } from "@/lib/money";
```

- [ ] **Step 2: Trocar o parse do valor (linha 61)**

```tsx
    const amountCents = reaisToCents(amount);
```

- [ ] **Step 3: Trocar o placeholder do input de valor (linha 129)**

```tsx
          <input className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" inputMode="decimal" placeholder="Valor (R$) ex: 1234,56" value={amount} onChange={(e) => setAmount(e.target.value)} />
```

- [ ] **Step 4: `aria-label` por-regra no botão excluir (linha 172)**

```tsx
              <button type="button" onClick={() => remove(r.id)} aria-label={`Excluir ${r.name}`} className="shrink-0 text-xs text-red-600">excluir</button>
```

- [ ] **Step 5: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 6: Commit**

```bash
git add components/RecurringManager.tsx
git commit -m "feat(fase3): RecurringManager valor em reais + aria-label por-regra (polish)"
```

---

### Task 4: Guard de `?status=` em `lancamentos`

**Files:**
- Modify: `app/(app)/lancamentos/page.tsx:27-28`

**Interfaces:**
- Consumes: `TxStatus` (`@prisma/client`, já importado).
- Produces: nada novo.

- [ ] **Step 1: Trocar o cast cego (linhas 27-28) por allow-list**

```tsx
  const statusParam = typeof sp.status === "string" ? sp.status : "CLEARED";
  const VALID_STATUS = new Set<TxStatus>(["PENDING", "CLEARED"]);
  const status: TxStatus | undefined =
    statusParam === "ALL"
      ? undefined
      : VALID_STATUS.has(statusParam as TxStatus)
        ? (statusParam as TxStatus)
        : "CLEARED";
```

(`statusParam` segue sendo passado como `current.status` ao `TxFilters` na linha 51 — manter.)

- [ ] **Step 2: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 3: Commit**

```bash
git add app/(app)/lancamentos/page.tsx
git commit -m "feat(fase3): guard allow-list para ?status= (polish)"
```

---

## PARTE B — Domínio puro do cartão

### Task 5: `lib/domain/cardInvoice.ts` — roteamento e resumo de fatura

**Files:**
- Create: `lib/domain/cardInvoice.ts`
- Test: `test/domain/cardInvoice.test.ts`

**Interfaces:**
- Consumes: `noonSP`, `lastDayOfMonth`, `addMonths` de `lib/domain/recurrence.ts`.
- Produces:
  - `invoiceMonthForPurchase(purchaseDate: Date, closingDay: number): string` (`"YYYY-MM"`)
  - `closingDateFor(month: string, closingDay: number): Date`
  - `dueDateFor(month: string, closingDay: number, dueDay: number): Date`
  - `type InvoiceLite = { month: string; status: "OPEN" | "CLOSED" | "PAID"; totalCents: number }`
  - `summarizeCard(invoices: InvoiceLite[], currentBillingMonth: string): { dueCents: number; currentInvoiceCents: number; usedCents: number }`

- [ ] **Step 1: Escrever os testes que falham**

Create `test/domain/cardInvoice.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  invoiceMonthForPurchase,
  closingDateFor,
  dueDateFor,
  summarizeCard,
  type InvoiceLite,
} from "../../lib/domain/cardInvoice";
import { noonSP } from "../../lib/domain/recurrence";

const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("invoiceMonthForPurchase", () => {
  it("compra até o fechamento cai na fatura do mês", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 6, 15), 20)).toBe("2026-06");
    expect(invoiceMonthForPurchase(noonSP(2026, 6, 20), 20)).toBe("2026-06");
  });
  it("compra depois do fechamento cai na fatura do mês seguinte", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 6, 25), 20)).toBe("2026-07");
  });
  it("vira o ano", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 12, 25), 20)).toBe("2027-01");
  });
  it("clampa closingDay 31 em mês curto (fev)", () => {
    expect(invoiceMonthForPurchase(noonSP(2026, 2, 28), 31)).toBe("2026-02");
  });
});

describe("closingDateFor / dueDateFor", () => {
  it("closingDate no dia de fechamento (clamp em mês curto)", () => {
    expect(iso(closingDateFor("2026-06", 20))).toBe("2026-06-20");
    expect(iso(closingDateFor("2026-02", 31))).toBe("2026-02-28");
  });
  it("dueDay <= closingDay → vence no mês seguinte ao fechamento", () => {
    expect(iso(dueDateFor("2026-06", 20, 5))).toBe("2026-07-05");
  });
  it("dueDay > closingDay → vence no mesmo mês do fechamento", () => {
    expect(iso(dueDateFor("2026-06", 5, 15))).toBe("2026-06-15");
  });
});

describe("summarizeCard", () => {
  it("devido = ciclo atual + atrasadas não pagas; futuras só em usado", () => {
    const invs: InvoiceLite[] = [
      { month: "2026-04", status: "PAID", totalCents: 9999 },
      { month: "2026-05", status: "CLOSED", totalCents: 10000 },
      { month: "2026-06", status: "OPEN", totalCents: 5000 },
      { month: "2026-07", status: "OPEN", totalCents: 5000 },
    ];
    const r = summarizeCard(invs, "2026-06");
    expect(r.dueCents).toBe(15000); // mai (closed) + jun (open), pula abr (paid) e jul (futura)
    expect(r.currentInvoiceCents).toBe(5000); // só jun
    expect(r.usedCents).toBe(20000); // tudo != PAID (mai+jun+jul)
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/domain/cardInvoice.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `lib/domain/cardInvoice.ts`**

```ts
import { noonSP, lastDayOfMonth, addMonths } from "./recurrence";

function ym(year: number, month1: number): string {
  return `${year}-${String(month1).padStart(2, "0")}`;
}

/** Mês ("YYYY-MM") da fatura em que uma compra cai: compra após o fechamento vai pra fatura do mês seguinte. */
export function invoiceMonthForPurchase(purchaseDate: Date, closingDay: number): string {
  const y = purchaseDate.getUTCFullYear();
  const m1 = purchaseDate.getUTCMonth() + 1;
  const day = purchaseDate.getUTCDate();
  const effClosing = Math.min(closingDay, lastDayOfMonth(y, m1));
  if (day <= effClosing) return ym(y, m1);
  const next = addMonths(noonSP(y, m1, 1), 1);
  return ym(next.getUTCFullYear(), next.getUTCMonth() + 1);
}

/** Data de fechamento (noon SP) da fatura do mês, com clamp pro último dia. */
export function closingDateFor(month: string, closingDay: number): Date {
  const [y, m1] = month.split("-").map(Number);
  return noonSP(y, m1, Math.min(closingDay, lastDayOfMonth(y, m1)));
}

/** Data de vencimento (noon SP). dueDay<=closingDay → mês seguinte ao fechamento; senão mesmo mês. */
export function dueDateFor(month: string, closingDay: number, dueDay: number): Date {
  const [y, m1] = month.split("-").map(Number);
  if (dueDay > closingDay) {
    return noonSP(y, m1, Math.min(dueDay, lastDayOfMonth(y, m1)));
  }
  const next = addMonths(noonSP(y, m1, 1), 1);
  const ny = next.getUTCFullYear();
  const nm1 = next.getUTCMonth() + 1;
  return noonSP(ny, nm1, Math.min(dueDay, lastDayOfMonth(ny, nm1)));
}

export type InvoiceLite = { month: string; status: "OPEN" | "CLOSED" | "PAID"; totalCents: number };

/**
 * Resumo do cartão a partir das faturas:
 * - dueCents: faturas com month <= ciclo atual e status != PAID (o que entra no "disponível").
 * - currentInvoiceCents: só a fatura do ciclo atual (status != PAID).
 * - usedCents: todas as faturas != PAID (limite usado, inclui parcelas futuras).
 * Comparação de "YYYY-MM" é lexicográfica (correta para datas ISO truncadas).
 */
export function summarizeCard(
  invoices: InvoiceLite[],
  currentBillingMonth: string,
): { dueCents: number; currentInvoiceCents: number; usedCents: number } {
  let dueCents = 0;
  let currentInvoiceCents = 0;
  let usedCents = 0;
  for (const inv of invoices) {
    if (inv.status === "PAID") continue;
    usedCents += inv.totalCents;
    if (inv.month <= currentBillingMonth) dueCents += inv.totalCents;
    if (inv.month === currentBillingMonth) currentInvoiceCents += inv.totalCents;
  }
  return { dueCents, currentInvoiceCents, usedCents };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/domain/cardInvoice.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/domain/cardInvoice.ts test/domain/cardInvoice.test.ts
git commit -m "feat(fase3): domínio puro de fatura (roteamento, datas, devido)"
```

---

### Task 6: `lib/domain/installment.ts` — divisão de parcelas

**Files:**
- Create: `lib/domain/installment.ts`
- Test: `test/domain/installment.test.ts`

**Interfaces:**
- Produces: `splitInstallments(totalCents: number, n: number): number[]` (Σ == total; resto na 1ª parcela).

- [ ] **Step 1: Escrever o teste que falha**

Create `test/domain/installment.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { splitInstallments } from "../../lib/domain/installment";

describe("splitInstallments", () => {
  it("divide igual quando exato", () => {
    expect(splitInstallments(100, 4)).toEqual([25, 25, 25, 25]);
  });
  it("joga o resto na 1ª parcela", () => {
    expect(splitInstallments(1000, 3)).toEqual([334, 333, 333]);
    expect(splitInstallments(101, 4)).toEqual([26, 25, 25, 25]);
  });
  it("n=1 devolve o total inteiro", () => {
    expect(splitInstallments(12345, 1)).toEqual([12345]);
  });
  it("soma das parcelas == total", () => {
    const parts = splitInstallments(99999, 7);
    expect(parts.reduce((s, p) => s + p, 0)).toBe(99999);
    expect(parts).toHaveLength(7);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/domain/installment.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `lib/domain/installment.ts`**

```ts
/** Divide um total em N parcelas inteiras; o resto (centavos) vai pra 1ª parcela. Σ === totalCents. */
export function splitInstallments(totalCents: number, n: number): number[] {
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? remainder : 0));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/domain/installment.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/domain/installment.ts test/domain/installment.test.ts
git commit -m "feat(fase3): domínio puro de parcelamento (split honesto)"
```

---

## PARTE C — Conta de cartão (validação + action)

### Task 7: `createAccountSchema`/`updateAccountSchema` aceitam CREDIT_CARD

**Files:**
- Modify: `lib/validation/accounts.ts`
- Test: `test/validation/schemas.test.ts`

**Interfaces:**
- Produces: `createAccountSchema` aceita `type: "CREDIT_CARD"` com `creditLimitCents?`, `closingDay?` (1-31), `dueDay?` (1-31); `superRefine` exige `closingDay`+`dueDay` quando cartão. `updateAccountSchema` ganha os 3 campos opcionais.

- [ ] **Step 1: Inverter/expandir o teste**

Trocar o bloco `it("rejeita tipo CREDIT_CARD (Fase 3)")` (linhas 16-18) de `test/validation/schemas.test.ts` por:

```ts
  it("aceita CREDIT_CARD com closingDay e dueDay válidos", () => {
    expect(
      createAccountSchema.safeParse({ name: "Nubank", type: "CREDIT_CARD", creditLimitCents: 500000, closingDay: 20, dueDay: 5 }).success,
    ).toBe(true);
  });
  it("rejeita CREDIT_CARD sem closingDay/dueDay", () => {
    expect(createAccountSchema.safeParse({ name: "C", type: "CREDIT_CARD" }).success).toBe(false);
  });
  it("rejeita closingDay fora de 1-31", () => {
    expect(createAccountSchema.safeParse({ name: "C", type: "CREDIT_CARD", closingDay: 40, dueDay: 5 }).success).toBe(false);
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/validation/schemas.test.ts`
Expected: FAIL — schema atual rejeita CREDIT_CARD (o `aceita...` falha).

- [ ] **Step 3: Implementar `lib/validation/accounts.ts`**

```ts
import { z } from "zod";

export const createAccountSchema = z
  .object({
    name: z.string().min(1),
    type: z.enum(["CHECKING", "SAVINGS", "CASH", "CREDIT_CARD"]),
    openingBalanceCents: z.number().int().default(0),
    creditLimitCents: z.number().int().nonnegative().optional(),
    closingDay: z.number().int().min(1).max(31).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "CREDIT_CARD") {
      if (v.closingDay == null)
        ctx.addIssue({ code: "custom", message: "Dia de fechamento obrigatório", path: ["closingDay"] });
      if (v.dueDay == null)
        ctx.addIssue({ code: "custom", message: "Dia de vencimento obrigatório", path: ["dueDay"] });
    }
  });

export const updateAccountSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  creditLimitCents: z.number().int().nonnegative().optional(),
  closingDay: z.number().int().min(1).max(31).optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
});

export const archiveAccountSchema = z.object({ id: z.string().min(1) });
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/validation/schemas.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/validation/accounts.ts test/validation/schemas.test.ts
git commit -m "feat(fase3): validação aceita conta CREDIT_CARD (closing/due/limit)"
```

---

### Task 8: `createAccount`/`updateAccount` gravam campos de cartão

**Files:**
- Modify: `lib/actions/accounts.ts`
- Test: `test/actions/accounts.test.ts` (criar)

**Interfaces:**
- Consumes: `createAccountSchema`/`updateAccountSchema` (Task 7).
- Produces: `createAccount` grava `creditLimitCents/closingDay/dueDay` e força `openingBalanceCents=0` em cartão. `updateAccount` aceita os 3 campos.

- [ ] **Step 1: Escrever o teste que falha**

Create `test/actions/accounts.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant

import { createAccount } from "../../lib/actions/accounts";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("createAccount — cartão", () => {
  it("grava closingDay/dueDay/creditLimit e força openingBalance 0", async () => {
    const res = await createAccount({
      name: "Nubank",
      type: "CREDIT_CARD",
      openingBalanceCents: 99999, // deve ser ignorado/forçado a 0
      creditLimitCents: 500000,
      closingDay: 20,
      dueDay: 5,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.type).toBe("CREDIT_CARD");
    expect(res.data.openingBalanceCents).toBe(0);
    expect(res.data.creditLimitCents).toBe(500000);
    expect(res.data.closingDay).toBe(20);
    expect(res.data.dueDay).toBe(5);
  });

  it("conta de ativo não grava campos de cartão", async () => {
    const res = await createAccount({ name: "Corrente", type: "CHECKING", openingBalanceCents: 1000 });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.openingBalanceCents).toBe(1000);
    expect(res.data.closingDay).toBeNull();
    expect(res.data.dueDay).toBeNull();
    expect(res.data.creditLimitCents).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/actions/accounts.test.ts`
Expected: FAIL — `openingBalanceCents` vem 99999 (não forçado) e campos de cartão `null`.

- [ ] **Step 3: Implementar — trocar `createAccount`/`updateAccount` em `lib/actions/accounts.ts`**

```ts
export const createAccount = defineAction(createAccountSchema, async (db, _ctx, input) => {
  const isCard = input.type === "CREDIT_CARD";
  return db.account.create({
    data: {
      name: input.name,
      type: input.type,
      openingBalanceCents: isCard ? 0 : input.openingBalanceCents,
      creditLimitCents: isCard ? input.creditLimitCents ?? null : null,
      closingDay: isCard ? input.closingDay ?? null : null,
      dueDay: isCard ? input.dueDay ?? null : null,
    },
  });
});

export const updateAccount = defineAction(updateAccountSchema, async (db, _ctx, input) => {
  const acc = await db.account.findUnique({ where: { id: input.id } }); // RLS escopa
  if (!acc) throw new Error("Conta não encontrada");
  return db.account.update({
    where: { id: input.id },
    data: {
      name: input.name ?? acc.name,
      creditLimitCents: input.creditLimitCents ?? acc.creditLimitCents,
      closingDay: input.closingDay ?? acc.closingDay,
      dueDay: input.dueDay ?? acc.dueDay,
    },
  });
});
```

(`archiveAccount` e `listAccounts` ficam como estão.)

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/actions/accounts.test.ts`
Expected: PASS.

- [ ] **Step 5: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK.

- [ ] **Step 6: Commit**

```bash
git add lib/actions/accounts.ts test/actions/accounts.test.ts
git commit -m "feat(fase3): createAccount/updateAccount gravam campos de cartão"
```

---

## PARTE D — Geração/maturação de fatura

### Task 9: `lib/cardInvoice/generate.ts` — upsert idempotente + maturação

**Files:**
- Create: `lib/cardInvoice/generate.ts`
- Test: `test/cardInvoice/generate.test.ts`

**Interfaces:**
- Consumes: `invoiceMonthForPurchase`, `closingDateFor`, `dueDateFor` (Task 5); `noonSP` (`lib/domain/recurrence`); `todayInSP` (`lib/validation/_shared`); `withWorkspace`, `ScopedPrismaClient` (`lib/tenant`).
- Produces:
  - `ensureInvoiceForPurchaseWith(db: ScopedPrismaClient, workspaceId: string, account: { id: string; closingDay: number; dueDay: number }, purchaseDate: Date): Promise<string>` (id da fatura)
  - `matureInvoicesWith(db: ScopedPrismaClient, workspaceId: string): Promise<void>`
  - `matureCardInvoices(workspaceId: string): Promise<void>` (wrapper RSC)

- [ ] **Step 1: Escrever o teste de integração que falha**

Create `test/cardInvoice/generate.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { ensureInvoiceForPurchaseWith, matureCardInvoices } from "../../lib/cardInvoice/generate";
import { noonSP } from "../../lib/domain/recurrence";
import { todayInSP } from "../../lib/validation/_shared";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function makeCard() {
  return withWorkspace(WS_A, (db) =>
    db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
  );
}

describe("ensureInvoiceForPurchaseWith", () => {
  it("cria a fatura uma vez e é idempotente no mesmo mês", async () => {
    const card = await makeCard();
    const id1 = await withWorkspace(WS_A, (db) =>
      ensureInvoiceForPurchaseWith(db, WS_A, { id: card.id, closingDay: 20, dueDay: 5 }, noonSP(2026, 6, 10)));
    const id2 = await withWorkspace(WS_A, (db) =>
      ensureInvoiceForPurchaseWith(db, WS_A, { id: card.id, closingDay: 20, dueDay: 5 }, noonSP(2026, 6, 15)));
    expect(id1).toBe(id2);
    const count = await withWorkspace(WS_A, (db) => db.cardInvoice.count({ where: { accountId: card.id } }));
    expect(count).toBe(1);
    const inv = await withWorkspace(WS_A, (db) => db.cardInvoice.findUnique({ where: { id: id1 } }));
    expect(inv?.month).toBe("2026-06");
    expect(inv?.status).toBe("OPEN");
  });
});

describe("matureCardInvoices", () => {
  it("fecha fatura OPEN vencida (closingDate <= hoje), nunca toca PAID", async () => {
    const card = await makeCard();
    const past = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() - 5 * 86_400_000);
    const future = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() + 5 * 86_400_000);
    const ids = await withWorkspace(WS_A, async (db) => {
      const closed = await db.cardInvoice.create({ data: { accountId: card.id, month: "2026-01", closingDate: past, dueDate: past, status: "OPEN" } });
      const open = await db.cardInvoice.create({ data: { accountId: card.id, month: "2026-02", closingDate: future, dueDate: future, status: "OPEN" } });
      const paid = await db.cardInvoice.create({ data: { accountId: card.id, month: "2026-03", closingDate: past, dueDate: past, status: "PAID" } });
      return { closed: closed.id, open: open.id, paid: paid.id };
    });
    await matureCardInvoices(WS_A);
    const after = await withWorkspace(WS_A, (db) => db.cardInvoice.findMany({ where: { accountId: card.id } }));
    const byId = new Map(after.map((i) => [i.id, i.status]));
    expect(byId.get(ids.closed)).toBe("CLOSED");
    expect(byId.get(ids.open)).toBe("OPEN");
    expect(byId.get(ids.paid)).toBe("PAID");
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/cardInvoice/generate.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `lib/cardInvoice/generate.ts`**

```ts
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { noonSP } from "../domain/recurrence";
import { todayInSP } from "../validation/_shared";
import { invoiceMonthForPurchase, closingDateFor, dueDateFor } from "../domain/cardInvoice";

function todaySPNoon(): Date {
  const [y, m, d] = todayInSP().split("-").map(Number);
  return noonSP(y, m, d);
}

/**
 * NÚCLEO: garante (idempotente) a CardInvoice da compra e devolve seu id. Recebe `db` JÁ escopado.
 * Usa createMany({skipDuplicates}) + findUnique (mesmo padrão da recorrência) — NÃO upsert:
 * o RelaxCreate em lib/tenant.ts só relaxa create/createMany; o `create` do upsert exigiria
 * workspaceId estático e quebraria o tsc (a extension injeta workspaceId só em runtime).
 */
export async function ensureInvoiceForPurchaseWith(
  db: ScopedPrismaClient,
  _workspaceId: string,
  account: { id: string; closingDay: number; dueDay: number },
  purchaseDate: Date,
): Promise<string> {
  const month = invoiceMonthForPurchase(purchaseDate, account.closingDay);
  const closingDate = closingDateFor(month, account.closingDay);
  const dueDate = dueDateFor(month, account.closingDay, account.dueDay);
  await db.cardInvoice.createMany({
    data: [{ accountId: account.id, month, closingDate, dueDate, status: "OPEN" }],
    skipDuplicates: true, // idempotente via @@unique([accountId, month])
  });
  const inv = await db.cardInvoice.findUnique({
    where: { accountId_month: { accountId: account.id, month } },
  });
  if (!inv) throw new Error("Falha ao garantir fatura");
  return inv.id;
}

/** NÚCLEO: fecha faturas OPEN cujo fechamento já passou. Nunca toca PAID. */
export async function matureInvoicesWith(db: ScopedPrismaClient, _workspaceId: string): Promise<void> {
  await db.cardInvoice.updateMany({
    where: { status: "OPEN", closingDate: { lte: todaySPNoon() } },
    data: { status: "CLOSED" },
  });
}

/** WRAPPER RSC: abre o próprio withWorkspace (write fora de defineAction; precedente = generateDueOccurrences). */
export async function matureCardInvoices(workspaceId: string): Promise<void> {
  await withWorkspace(workspaceId, (db) => matureInvoicesWith(db, workspaceId));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/cardInvoice/generate.test.ts`
Expected: PASS.

- [ ] **Step 5: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK (o `upsert` tipado com `accountId_month` e `create` sem `workspaceId`; a extension injeta).

- [ ] **Step 6: Commit**

```bash
git add lib/cardInvoice/generate.ts test/cardInvoice/generate.test.ts
git commit -m "feat(fase3): motor de fatura on-demand (upsert idempotente + maturação)"
```

---

## PARTE E — Compra no cartão (quick-add backend) + parcelamento

### Task 10: `createTransactionSchema` aceita `installments`

**Files:**
- Modify: `lib/validation/transactions.ts:4-11`
- Test: `test/validation/schemas.test.ts`

**Interfaces:**
- Produces: `createTransactionSchema` com `installments?: number` (int, 1-36).

- [ ] **Step 1: Escrever o teste**

Acrescentar dentro do `describe("validação", ...)` em `test/validation/schemas.test.ts`:

```ts
  it("aceita installments 1-36 e rejeita fora", () => {
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2026-06-19", installments: 12 }).success).toBe(true);
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2026-06-19", installments: 0 }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2026-06-19", installments: 37 }).success).toBe(false);
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/validation/schemas.test.ts`
Expected: FAIL — `installments: 0`/`37` ainda passam (campo ignorado).

- [ ] **Step 3: Implementar — adicionar o campo em `createTransactionSchema`**

```ts
export const createTransactionSchema = z.object({
  accountId: z.string().min(1),
  categoryId: z.string().nullish(),
  type: z.enum(["EXPENSE", "INCOME"]), // TRANSFER vai por createTransfer
  amountCents: cents,
  date: futureOkDate,
  description: z.string().nullish(),
  installments: z.number().int().min(1).max(36).optional(),
});
```

(`updateTransactionSchema = createTransactionSchema.partial().extend(...)` continua válido.)

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/validation/schemas.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/validation/transactions.ts test/validation/schemas.test.ts
git commit -m "feat(fase3): createTransactionSchema aceita installments (1-36)"
```

---

### Task 11: `createTransaction` — ramo de compra no cartão (fatura + parcelas)

**Files:**
- Modify: `lib/actions/transactions.ts`
- Test: `test/actions/cardPurchases.test.ts` (criar)

**Interfaces:**
- Consumes: `splitInstallments` (Task 6); `ensureInvoiceForPurchaseWith` (Task 9); `addMonths` (`lib/domain/recurrence`); `randomUUID` (`node:crypto`).
- Produces: `createTransaction` ramifica quando `account.type === "CREDIT_CARD"` && `type === "EXPENSE"`: cria N transações `CLEARED` com `cardInvoiceId`, `installmentGroupId/Seq/Total`, uma por fatura mensal; retorna `{ count }`. Caso contrário, comportamento atual inalterado.

- [ ] **Step 1: Escrever o teste de integração que falha**

Create `test/actions/cardPurchases.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant

import { createTransaction } from "../../lib/actions/transactions";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

async function makeCard(ws: string) {
  return withWorkspace(ws, (db) =>
    db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
  );
}

describe("createTransaction — compra simples no cartão", () => {
  it("cria 1 transação CLEARED ligada à fatura do mês", async () => {
    const card = await makeCard(WS_A);
    const res = await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 10000, date: "2026-06-10" });
    expect(res.ok).toBe(true);
    const txs = await withWorkspace(WS_A, (db) => db.transaction.findMany({ where: { accountId: card.id } }));
    expect(txs).toHaveLength(1);
    expect(txs[0].status).toBe("CLEARED");
    expect(txs[0].cardInvoiceId).not.toBeNull();
    const inv = await withWorkspace(WS_A, (db) => db.cardInvoice.findUnique({ where: { id: txs[0].cardInvoiceId! } }));
    expect(inv?.month).toBe("2026-06");
  });
});

describe("createTransaction — compra parcelada no cartão", () => {
  it("cria N parcelas em faturas consecutivas, mesmo grupo, soma == total", async () => {
    const card = await makeCard(WS_A);
    const res = await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 1000, date: "2026-06-10", installments: 3 });
    expect(res.ok).toBe(true);
    const txs = await withWorkspace(WS_A, (db) =>
      db.transaction.findMany({ where: { accountId: card.id }, orderBy: { installmentSeq: "asc" }, include: { cardInvoice: true } }));
    expect(txs).toHaveLength(3);
    expect(txs.reduce((s, t) => s + t.amountCents, 0)).toBe(1000);
    expect(txs[0].amountCents).toBe(334); // resto na 1ª
    const groupIds = new Set(txs.map((t) => t.installmentGroupId));
    expect(groupIds.size).toBe(1);
    expect([...groupIds][0]).not.toBeNull();
    expect(txs.map((t) => t.cardInvoice?.month)).toEqual(["2026-06", "2026-07", "2026-08"]);
    expect(txs.map((t) => t.installmentSeq)).toEqual([1, 2, 3]);
    expect(txs.every((t) => t.installmentTotal === 3)).toBe(true);
  });
});

describe("createTransaction — cartão de outro espaço", () => {
  it("rejeita compra em cartão de WS_B com ok:false", async () => {
    const cardB = await makeCard(WS_B);
    const res = await createTransaction({ accountId: cardB.id, type: "EXPENSE", amountCents: 100, date: "2026-06-10" });
    expect(res.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/actions/cardPurchases.test.ts`
Expected: FAIL — hoje a compra de cartão cai no ramo genérico (sem `cardInvoiceId`, sem parcelas).

- [ ] **Step 3: Implementar — reescrever `lib/actions/transactions.ts`**

Topo do arquivo (imports): adicionar `randomUUID`, `addMonths`, `splitInstallments`, `ensureInvoiceForPurchaseWith`:

```ts
"use server";
import { randomUUID } from "node:crypto";
import { defineAction } from "./defineAction";
import type { ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import { addMonths } from "../domain/recurrence";
import { splitInstallments } from "../domain/installment";
import { ensureInvoiceForPurchaseWith } from "../cardInvoice/generate";
import {
  createTransactionSchema,
  updateTransactionSchema,
  deleteTransactionSchema,
} from "../validation/transactions";
```

Substituir a função `createTransaction` (linhas 18-32) por:

```ts
export const createTransaction = defineAction(createTransactionSchema, async (db, ctx, input) => {
  await assertOwned(db, input.accountId, input.categoryId);
  const account = await db.account.findUnique({ where: { id: input.accountId } });
  if (!account) throw new Error("Conta não pertence ao espaço");

  // Ramo cartão: despesa em CREDIT_CARD roteia pra fatura(s); status sempre CLEARED.
  if (account.type === "CREDIT_CARD" && input.type === "EXPENSE") {
    if (account.closingDay == null || account.dueDay == null)
      throw new Error("Cartão sem dia de fechamento/vencimento configurado");
    const card = { id: account.id, closingDay: account.closingDay, dueDay: account.dueDay };
    const n = input.installments ?? 1;
    const purchaseDate = new Date(input.date + "T12:00:00-03:00");
    const amounts = splitInstallments(input.amountCents, n);
    const groupId = n > 1 ? randomUUID() : null;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const parcelaDate = addMonths(purchaseDate, i);
      const cardInvoiceId = await ensureInvoiceForPurchaseWith(db, ctx.workspaceId, card, parcelaDate);
      rows.push({
        accountId: account.id,
        categoryId: input.categoryId ?? null,
        type: "EXPENSE" as const,
        amountCents: amounts[i],
        date: parcelaDate,
        description: input.description ?? null,
        status: "CLEARED" as const,
        cardInvoiceId,
        installmentGroupId: groupId,
        installmentSeq: n > 1 ? i + 1 : null,
        installmentTotal: n > 1 ? n : null,
        createdByUserId: ctx.userId,
      });
    }
    await db.transaction.createMany({ data: rows });
    return { count: rows.length };
  }

  // Conta líquida: comportamento atual (status por data).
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
```

(`assertOwned`, `updateTransaction`, `deleteTransaction` ficam inalterados.)

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/actions/cardPurchases.test.ts`
Expected: PASS.

- [ ] **Step 5: Garantir que os testes existentes de transação seguem verdes**

Run: `npm test -- test/actions/transactions.test.ts`
Expected: PASS (o ramo líquido não mudou).

- [ ] **Step 6: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK.

- [ ] **Step 7: Commit**

```bash
git add lib/actions/transactions.ts test/actions/cardPurchases.test.ts
git commit -m "feat(fase3): createTransaction roteia despesa de cartão p/ fatura + parcelamento"
```

---

## PARTE F — Pagar fatura

### Task 12: `payCardInvoice` (validação + action)

**Files:**
- Create: `lib/validation/cardInvoices.ts`
- Create: `lib/actions/cardInvoices.ts`
- Test: `test/actions/payInvoice.test.ts`

**Interfaces:**
- Consumes: `defineAction`, `ScopedPrismaClient`, `todayInSP`, `randomUUID`.
- Produces:
  - `payCardInvoiceSchema = z.object({ invoiceId: string, fromAccountId: string })`
  - `payCardInvoice(raw): ActionResult<{ invoiceId: string; paidCents: number }>` — cria par TRANSFER (OUT do ativo / IN no cartão) + marca fatura `PAID`, atômico. Só integral.

- [ ] **Step 1: Escrever o teste de integração que falha**

Create `test/actions/payInvoice.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { createTransaction } from "../../lib/actions/transactions";
import { payCardInvoice } from "../../lib/actions/cardInvoices";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("payCardInvoice", () => {
  it("marca fatura PAID e cria par TRANSFER (OUT ativo / IN cartão)", async () => {
    const { card, checking } = await withWorkspace(WS_A, async (db) => ({
      card: await db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
      checking: await db.account.create({ data: { name: "Corrente", type: "CHECKING", openingBalanceCents: 100000 } }),
    }));
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 30000, date: "2026-06-10" });
    const tx = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { accountId: card.id } }));
    const invoiceId = tx!.cardInvoiceId!;

    const res = await payCardInvoice({ invoiceId, fromAccountId: checking.id });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("ok");
    expect(res.data.paidCents).toBe(30000);

    const inv = await withWorkspace(WS_A, (db) => db.cardInvoice.findUnique({ where: { id: invoiceId } }));
    expect(inv?.status).toBe("PAID");

    const legs = await withWorkspace(WS_A, (db) => db.transaction.findMany({ where: { type: "TRANSFER" } }));
    expect(legs).toHaveLength(2);
    const out = legs.find((l) => l.accountId === checking.id);
    const inLeg = legs.find((l) => l.accountId === card.id);
    expect(out?.transferDirection).toBe("OUT");
    expect(inLeg?.transferDirection).toBe("IN");
    expect(out?.amountCents).toBe(30000);
  });

  it("recusa pagar fatura já paga", async () => {
    const { card, checking } = await withWorkspace(WS_A, async (db) => ({
      card: await db.account.create({ data: { name: "C", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
      checking: await db.account.create({ data: { name: "Cc", type: "CHECKING" } }),
    }));
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 1000, date: "2026-06-10" });
    const tx = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { accountId: card.id } }));
    const invoiceId = tx!.cardInvoiceId!;
    await payCardInvoice({ invoiceId, fromAccountId: checking.id });
    const again = await payCardInvoice({ invoiceId, fromAccountId: checking.id });
    expect(again.ok).toBe(false);
  });

  it("recusa pagar a partir de um cartão", async () => {
    const { card } = await withWorkspace(WS_A, async (db) => ({
      card: await db.account.create({ data: { name: "C", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
    }));
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 1000, date: "2026-06-10" });
    const tx = await withWorkspace(WS_A, (db) => db.transaction.findFirst({ where: { accountId: card.id } }));
    const res = await payCardInvoice({ invoiceId: tx!.cardInvoiceId!, fromAccountId: card.id });
    expect(res.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/actions/payInvoice.test.ts`
Expected: FAIL — módulos não existem.

- [ ] **Step 3: Implementar `lib/validation/cardInvoices.ts`**

```ts
import { z } from "zod";

export const payCardInvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  fromAccountId: z.string().min(1),
});
```

- [ ] **Step 4: Implementar `lib/actions/cardInvoices.ts`**

```ts
"use server";
import { randomUUID } from "node:crypto";
import { defineAction } from "./defineAction";
import { payCardInvoiceSchema } from "../validation/cardInvoices";
import { todayInSP } from "../validation/_shared";

export const payCardInvoice = defineAction(payCardInvoiceSchema, async (db, ctx, input) => {
  const invoice = await db.cardInvoice.findUnique({ where: { id: input.invoiceId } });
  if (!invoice) throw new Error("Fatura não encontrada");
  if (invoice.status === "PAID") throw new Error("Fatura já paga");

  const from = await db.account.findUnique({ where: { id: input.fromAccountId } });
  if (!from) throw new Error("Conta de origem não pertence ao espaço");
  if (from.type === "CREDIT_CARD") throw new Error("Pague a fatura a partir de uma conta de ativo");
  if (from.archived) throw new Error("Conta arquivada");

  const agg = await db.transaction.aggregate({
    where: { cardInvoiceId: input.invoiceId, type: "EXPENSE" },
    _sum: { amountCents: true },
  });
  const total = agg._sum.amountCents ?? 0;
  if (total <= 0) throw new Error("Fatura sem valor a pagar");

  const transferGroupId = randomUUID();
  const date = new Date(todayInSP() + "T12:00:00-03:00");
  const base = {
    amountCents: total,
    type: "TRANSFER" as const,
    date,
    description: `Pagamento fatura ${invoice.month}`,
    status: "CLEARED" as const,
    transferGroupId,
    createdByUserId: ctx.userId,
    categoryId: null,
  };
  await db.transaction.createMany({
    data: [
      { ...base, accountId: input.fromAccountId, transferDirection: "OUT" },
      { ...base, accountId: invoice.accountId, transferDirection: "IN" },
    ],
  });
  await db.cardInvoice.update({ where: { id: input.invoiceId }, data: { status: "PAID" } });
  return { invoiceId: input.invoiceId, paidCents: total };
});
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npm test -- test/actions/payInvoice.test.ts`
Expected: PASS.

- [ ] **Step 6: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK.

- [ ] **Step 7: Commit**

```bash
git add lib/validation/cardInvoices.ts lib/actions/cardInvoices.ts test/actions/payInvoice.test.ts
git commit -m "feat(fase3): payCardInvoice (par TRANSFER + marca PAID, integral)"
```

---

## PARTE G — Camada de dados (devido, próximas faturas, detalhe) + segregação

### Task 13: `lib/data/cardInvoices.ts` — leituras RSC do cartão

**Files:**
- Create: `lib/data/cardInvoices.ts`
- Test: `test/data/cardInvoices.test.ts`

**Interfaces:**
- Consumes: `summarizeCard`, `invoiceMonthForPurchase` (Task 5); `withWorkspace`, `ScopedPrismaClient` (`lib/tenant`); `todayInSP`.
- Produces:
  - `type CardInvoiceRow` e `cardInvoiceRowsWith(db, ws): Promise<CardInvoiceRow[]>`
  - `type CardDerived` e `cardDerivedWith(db, ws, cards): Promise<Map<string, CardDerived>>`
  - `getCardDerived(ws): Promise<Map<string, CardDerived>>`
  - `type UpcomingInvoice` e `getUpcomingInvoices(ws): Promise<UpcomingInvoice[]>`
  - `type CardInvoiceView` e `getCardInvoices(ws, accountId): Promise<CardInvoiceView[]>`

- [ ] **Step 1: Escrever o teste (inclui isolamento) que falha**

Create `test/data/cardInvoices.test.ts`:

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

import { createTransaction } from "../../lib/actions/transactions";
import { getCardDerived, getUpcomingInvoices, getCardInvoices } from "../../lib/data/cardInvoices";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

describe("getCardInvoices / getUpcomingInvoices / getCardDerived", () => {
  it("agrega total por fatura e lista próximas/devido", async () => {
    const card = await withWorkspace(WS_A, (db) =>
      db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5, creditLimitCents: 500000 } }));
    // 2 parcelas: jun + jul
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 20000, date: "2026-06-10", installments: 2 });

    const invoices = await getCardInvoices(WS_A, card.id);
    expect(invoices.map((i) => i.month).sort()).toEqual(["2026-06", "2026-07"]);
    expect(invoices.reduce((s, i) => s + i.totalCents, 0)).toBe(20000);

    const derived = await getCardDerived(WS_A);
    const d = derived.get(card.id);
    expect(d).toBeTruthy();
    expect(d!.creditUsedCents).toBe(20000); // ambas as parcelas usam limite

    const upcoming = await getUpcomingInvoices(WS_A);
    expect(upcoming.every((u) => u.totalCents > 0)).toBe(true);
    expect(upcoming.some((u) => u.cardName === "Nubank")).toBe(true);
  });

  it("isolamento: WS_A não vê faturas de WS_B", async () => {
    // cartão + compra em WS_B
    const cardB = await withWorkspace(WS_B, (db) =>
      db.account.create({ data: { name: "CartãoB", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }));
    await withWorkspace(WS_B, (db) =>
      db.cardInvoice.create({ data: { accountId: cardB.id, month: "2026-06", closingDate: new Date("2026-06-20T12:00:00-03:00"), dueDate: new Date("2026-07-05T12:00:00-03:00"), status: "OPEN" } }));

    // WS_A (default do mock) não enxerga nada
    const derivedA = await getCardDerived(WS_A);
    expect(derivedA.size).toBe(0);
    const upcomingA = await getUpcomingInvoices(WS_A);
    expect(upcomingA).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/data/cardInvoices.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `lib/data/cardInvoices.ts`**

```ts
import "server-only";
import type { PrismaClient, InvoiceStatus } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import { invoiceMonthForPurchase, summarizeCard } from "../domain/cardInvoice";

export type CardInvoiceRow = {
  id: string;
  accountId: string;
  cardName: string;
  month: string;
  closingDate: Date;
  dueDate: Date;
  status: InvoiceStatus;
  totalCents: number;
};

/** NÚCLEO: todas as faturas do espaço com o total de DESPESAS somado por fatura. $queryRaw → workspaceId explícito. */
export async function cardInvoiceRowsWith(db: ScopedPrismaClient, workspaceId: string): Promise<CardInvoiceRow[]> {
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT ci.id, ci."accountId", a.name AS "cardName", ci.month,
           ci."closingDate", ci."dueDate", ci.status,
           COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t."amountCents" ELSE 0 END), 0)::int AS "totalCents"
    FROM "CardInvoice" ci
    JOIN "Account" a ON a.id = ci."accountId" AND a."workspaceId" = ci."workspaceId"
    LEFT JOIN "Transaction" t ON t."cardInvoiceId" = ci.id AND t."workspaceId" = ci."workspaceId"
    WHERE ci."workspaceId" = ${workspaceId}
    GROUP BY ci.id, ci."accountId", a.name, ci.month, ci."closingDate", ci."dueDate", ci.status
  ` ) as CardInvoiceRow[];
  return rows.map((r) => ({ ...r, totalCents: Number(r.totalCents) }));
}

export type CardDerived = {
  accountId: string;
  currentInvoiceCents: number;
  invoiceDueCents: number;
  creditUsedCents: number;
  daysToClosing: number | null;
  daysToDue: number | null;
};

const DAY_MS = 86_400_000;

/** NÚCLEO: derivados por cartão (fatura atual, devido, limite usado, dias). */
export async function cardDerivedWith(
  db: ScopedPrismaClient,
  workspaceId: string,
  cards: { id: string; closingDay: number; dueDay: number }[],
): Promise<Map<string, CardDerived>> {
  const rows = await cardInvoiceRowsWith(db, workspaceId);
  const today = new Date(todayInSP() + "T12:00:00-03:00");
  const map = new Map<string, CardDerived>();
  for (const card of cards) {
    const invs = rows.filter((r) => r.accountId === card.id);
    const currentMonth = invoiceMonthForPurchase(today, card.closingDay);
    const { dueCents, currentInvoiceCents, usedCents } = summarizeCard(
      invs.map((r) => ({ month: r.month, status: r.status, totalCents: r.totalCents })),
      currentMonth,
    );
    const currentInv = invs.find((r) => r.month === currentMonth);
    map.set(card.id, {
      accountId: card.id,
      currentInvoiceCents,
      invoiceDueCents: dueCents,
      creditUsedCents: usedCents,
      daysToClosing: currentInv ? Math.ceil((currentInv.closingDate.getTime() - today.getTime()) / DAY_MS) : null,
      daysToDue: currentInv ? Math.ceil((currentInv.dueDate.getTime() - today.getTime()) / DAY_MS) : null,
    });
  }
  return map;
}

/** WRAPPER RSC: derivados de todos os cartões do espaço. */
export async function getCardDerived(workspaceId: string): Promise<Map<string, CardDerived>> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await db.account.findMany({ where: { type: "CREDIT_CARD" } });
    const cards = accounts.flatMap((a) =>
      a.closingDay != null && a.dueDay != null ? [{ id: a.id, closingDay: a.closingDay, dueDay: a.dueDay }] : [],
    );
    return cardDerivedWith(db, workspaceId, cards);
  });
}

export type UpcomingInvoice = { id: string; dueDate: Date; cardName: string; month: string; totalCents: number };

/** WRAPPER RSC: faturas a vencer (não pagas, com valor, dueDate >= hoje), ordenadas por vencimento. */
export async function getUpcomingInvoices(workspaceId: string): Promise<UpcomingInvoice[]> {
  return withWorkspace(workspaceId, async (db) => {
    const rows = await cardInvoiceRowsWith(db, workspaceId);
    const today = new Date(todayInSP() + "T12:00:00-03:00");
    return rows
      .filter((r) => r.status !== "PAID" && r.totalCents > 0 && r.dueDate.getTime() >= today.getTime())
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
      .map((r) => ({ id: r.id, dueDate: r.dueDate, cardName: r.cardName, month: r.month, totalCents: r.totalCents }));
  });
}

export type CardInvoiceView = {
  id: string;
  month: string;
  closingDate: Date;
  dueDate: Date;
  status: InvoiceStatus;
  totalCents: number;
};

/** WRAPPER RSC: faturas de um cartão (mais recentes primeiro), p/ a tela de detalhe. */
export async function getCardInvoices(workspaceId: string, accountId: string): Promise<CardInvoiceView[]> {
  return withWorkspace(workspaceId, async (db) => {
    const rows = await cardInvoiceRowsWith(db, workspaceId);
    return rows
      .filter((r) => r.accountId === accountId)
      .sort((a, b) => (a.month < b.month ? 1 : -1))
      .map((r) => ({ id: r.id, month: r.month, closingDate: r.closingDate, dueDate: r.dueDate, status: r.status, totalCents: r.totalCents }));
  });
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/data/cardInvoices.test.ts`
Expected: PASS.

- [ ] **Step 5: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK.

- [ ] **Step 6: Commit**

```bash
git add lib/data/cardInvoices.ts test/data/cardInvoices.test.ts
git commit -m "feat(fase3): leituras RSC de cartão (devido, próximas faturas, detalhe)"
```

---

### Task 14: Segregar cartão do consolidado/disponível/projeção

**Files:**
- Modify: `lib/data/accounts.ts` (`AccountWithBalance`, `getConsolidatedBalance`)
- Modify: `lib/data/projection.ts` (`getProjection`, `getBalanceWithForecast`)
- Test: `test/data/cardSegregation.test.ts` (criar)

**Interfaces:**
- Consumes: `cardDerivedWith` (Task 13).
- Produces: consolidado = só contas de ativo; `disponivel = consolidado − Σ devido cartões`; projeção exclui transações de contas `CREDIT_CARD`. `AccountWithBalance` ganha campos opcionais de cartão.

- [ ] **Step 1: Escrever o teste que falha**

Create `test/data/cardSegregation.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { vi, beforeEach } from "vitest";

let _WS_A = "";
let USER_A = "";
vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: _WS_A, role: "OWNER", userId: USER_A })),
}));

import { createTransaction } from "../../lib/actions/transactions";
import { getConsolidatedBalance } from "../../lib/data/accounts";
import { getBalanceWithForecast } from "../../lib/data/projection";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  _WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("segregação do cartão no consolidado/disponível", () => {
  it("cartão não entra no consolidado; devido reduz o disponível", async () => {
    const { checking, card } = await withWorkspace(WS_A, async (db) => ({
      checking: await db.account.create({ data: { name: "Corrente", type: "CHECKING", openingBalanceCents: 100000 } }),
      card: await db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 20, dueDay: 5 } }),
    }));
    // compra no cartão que cai na fatura do ciclo atual (hoje)
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    await createTransaction({ accountId: card.id, type: "EXPENSE", amountCents: 30000, date: today });

    const bal = await getConsolidatedBalance(WS_A);
    expect(bal.consolidado).toBe(100000); // só o corrente
    expect(bal.disponivel).toBe(70000); // − devido do cartão (30000)

    const fc = await getBalanceWithForecast(WS_A);
    expect(fc.consolidado).toBe(100000);
    expect(fc.disponivel).toBe(70000);
  });
});
```

> Nota: o teste cria a compra com `date = hoje` para garantir que a fatura caia no ciclo atual (entra no devido). A maturação não é necessária aqui (a fatura do ciclo atual fica OPEN e já conta no devido).

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/data/cardSegregation.test.ts`
Expected: FAIL — hoje `consolidado` soma o saldo negativo do cartão e `disponivel === consolidado`.

- [ ] **Step 3: Editar `lib/data/accounts.ts`**

Trocar o tipo `AccountWithBalance` (linha 5) por:

```ts
export type AccountWithBalance = Account & {
  balanceCents: number;
  // derivados de cartão (preenchidos só p/ CREDIT_CARD, via merge na tela Contas)
  currentInvoiceCents?: number;
  invoiceDueCents?: number;
  creditUsedCents?: number;
  daysToClosing?: number | null;
  daysToDue?: number | null;
};
```

Adicionar import no topo (após a linha 3):

```ts
import { cardDerivedWith } from "./cardInvoices";
```

Trocar `getConsolidatedBalance` (linhas 33-37) por:

```ts
export async function getConsolidatedBalance(workspaceId: string): Promise<{ consolidado: number; disponivel: number }> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = accounts.filter((a) => a.type !== "CREDIT_CARD").reduce((s, a) => s + a.balanceCents, 0);
    const cards = accounts.flatMap((a) =>
      a.type === "CREDIT_CARD" && a.closingDay != null && a.dueDay != null
        ? [{ id: a.id, closingDay: a.closingDay, dueDay: a.dueDay }]
        : [],
    );
    const derived = await cardDerivedWith(db, workspaceId, cards);
    const devido = [...derived.values()].reduce((s, d) => s + d.invoiceDueCents, 0);
    return { consolidado, disponivel: consolidado - devido };
  });
}
```

- [ ] **Step 4: Editar `lib/data/projection.ts`**

Adicionar import (após a linha 5):

```ts
import { cardDerivedWith } from "./cardInvoices";
```

Trocar `getProjection` (linhas 24-32) por:

```ts
export async function getProjection(workspaceId: string, months = 12): Promise<MonthlyPoint[]> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = accounts.filter((a) => a.type !== "CREDIT_CARD").reduce((s, a) => s + a.balanceCents, 0);
    const pending = await db.transaction.findMany({ where: { status: "PENDING", account: { type: { not: "CREDIT_CARD" } } } });
    const deltas = pending.map((t) => ({ date: t.date, deltaCents: signedAmountCents(t) }));
    return monthlyProjection(consolidado, deltas, nextMonthKeys(todayInSP(), months));
  });
}
```

Trocar `getBalanceWithForecast` (linhas 34-48) por:

```ts
export async function getBalanceWithForecast(
  workspaceId: string,
): Promise<{ consolidado: number; disponivel: number; previstoFimMes: number }> {
  return withWorkspace(workspaceId, async (db) => {
    const accounts = await accountsWithBalance(db, workspaceId);
    const consolidado = accounts.filter((a) => a.type !== "CREDIT_CARD").reduce((s, a) => s + a.balanceCents, 0);
    const cards = accounts.flatMap((a) =>
      a.type === "CREDIT_CARD" && a.closingDay != null && a.dueDay != null
        ? [{ id: a.id, closingDay: a.closingDay, dueDay: a.dueDay }]
        : [],
    );
    const derived = await cardDerivedWith(db, workspaceId, cards);
    const devido = [...derived.values()].reduce((s, d) => s + d.invoiceDueCents, 0);
    const thisMonth = todayInSP().slice(0, 7);
    const pending = await db.transaction.findMany({ where: { status: "PENDING", account: { type: { not: "CREDIT_CARD" } } } });
    const upToMonthEnd = pending.reduce(
      (s, t) => (monthKeyOf(t.date) <= thisMonth ? s + signedAmountCents(t) : s),
      0,
    );
    return { consolidado, disponivel: consolidado - devido, previstoFimMes: consolidado + upToMonthEnd };
  });
}
```

(O helper `consolidadoFrom` na linha 20 deixa de ser usado por essas duas funções; pode ficar — `getProjection`/`getBalanceWithForecast` agora filtram inline. Se o lint acusar `consolidadoFrom` não usado, removê-lo.)

- [ ] **Step 5: Rodar e ver passar**

Run: `npm test -- test/data/cardSegregation.test.ts`
Expected: PASS.

- [ ] **Step 6: Garantir que os testes de projeção existentes seguem verdes**

Run: `npm test -- test/data/projection.test.ts test/isolation/projection-isolation.test.ts`
Expected: PASS (sem cartões nos cenários existentes, o comportamento é idêntico).

- [ ] **Step 7: Verificar build/tipos**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK (sem `consolidadoFrom` não usado; se acusar, remover).

- [ ] **Step 8: Commit**

```bash
git add lib/data/accounts.ts lib/data/projection.ts test/data/cardSegregation.test.ts
git commit -m "feat(fase3): segrega cartão do consolidado/disponível/projeção"
```

---

## PARTE H — UI

### Task 15: `AccountFormSheet` — campos condicionais de cartão

**Files:**
- Modify: `components/AccountFormSheet.tsx`

**Interfaces:**
- Consumes: `createAccount`/`updateAccount` (Task 8); `parseBRLToCents`, `formatCents`.
- Produces: form que, quando `type === "CREDIT_CARD"`, mostra Limite (R$), Dia de fechamento, Dia de vencimento, e esconde "Saldo inicial".

- [ ] **Step 1: Reescrever `components/AccountFormSheet.tsx`**

Substituir o arquivo inteiro por:

```tsx
"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { AccountType } from "@prisma/client";
import type { ActionResult } from "@/lib/actions/defineAction";
import { createAccount, updateAccount, archiveAccount } from "@/lib/actions/accounts";
import { parseBRLToCents, formatCents } from "@/lib/money";

type CreatePayload = {
  name: string;
  type: AccountType;
  openingBalanceCents: number;
  creditLimitCents?: number;
  closingDay?: number;
  dueDay?: number;
};
type UpdatePayload = { id: string; name?: string };
type ArchivePayload = { id: string };

const TYPE_LABELS: Record<AccountType, string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CASH: "Dinheiro",
  CREDIT_CARD: "Cartão de crédito",
};

const ACCOUNT_TYPES: AccountType[] = ["CHECKING", "SAVINGS", "CASH", "CREDIT_CARD"];

interface AccountFormSheetProps {
  /** undefined → create mode; an id string → edit mode */
  editId?: string;
  editName?: string;
  open: boolean;
  onClose: () => void;
}

export function AccountFormSheet({ editId, editName, open, onClose }: AccountFormSheetProps) {
  const router = useRouter();
  const isEdit = Boolean(editId);

  const [name, setName] = useState(editName ?? "");
  const [type, setType] = useState<AccountType>("CHECKING");
  const [openingBalance, setOpeningBalance] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isCard = type === "CREDIT_CARD";

  useEffect(() => {
    if (open) {
      setName(editName ?? "");
      setType("CHECKING");
      setOpeningBalance("");
      setCreditLimit("");
      setClosingDay("");
      setDueDay("");
      setErrorMsg(null);
      setFieldErrors({});
    }
  }, [open, editId, editName]);

  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) setTimeout(() => nameRef.current?.focus(), 50);
  }, [open]);

  if (!open) return null;

  function handleResult<T>(res: ActionResult<T>) {
    if (res.ok) {
      onClose();
      router.refresh();
    } else {
      setErrorMsg(res.error.message);
      setFieldErrors(res.error.fields ?? {});
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setFieldErrors({});
    try {
      if (isEdit && editId) {
        const payload: UpdatePayload = { id: editId, name };
        const res = await updateAccount(payload);
        handleResult(res);
      } else {
        const payload: CreatePayload = isCard
          ? {
              name,
              type,
              openingBalanceCents: 0,
              creditLimitCents: creditLimit ? parseBRLToCents(creditLimit) : undefined,
              closingDay: closingDay ? Number(closingDay) : undefined,
              dueDay: dueDay ? Number(dueDay) : undefined,
            }
          : { name, type, openingBalanceCents: parseBRLToCents(openingBalance) };
        const res = await createAccount(payload);
        handleResult(res);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Editar conta" : "Nova conta"}
        className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{isEdit ? "Editar conta" : "Nova conta"}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-gray-400 hover:text-gray-700" aria-label="Fechar">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {errorMsg && <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{errorMsg}</div>}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label htmlFor="account-name" className="mb-1 block text-sm font-medium text-gray-700">Nome</label>
            <input
              ref={nameRef}
              id="account-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Nubank, Caixa..."
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {fieldErrors["name"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["name"]}</p>}
          </div>

          {!isEdit && (
            <div>
              <label htmlFor="account-type" className="mb-1 block text-sm font-medium text-gray-700">Tipo</label>
              <select
                id="account-type"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>{TYPE_LABELS[t]}</option>
                ))}
              </select>
              {fieldErrors["type"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["type"]}</p>}
            </div>
          )}

          {!isEdit && !isCard && (
            <div>
              <label htmlFor="account-opening-balance" className="mb-1 block text-sm font-medium text-gray-700">Saldo inicial</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">R$</span>
                <input
                  id="account-opening-balance"
                  type="text"
                  inputMode="numeric"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              {openingBalance && <p className="mt-1 text-xs text-gray-500">= {formatCents(parseBRLToCents(openingBalance))}</p>}
              {fieldErrors["openingBalanceCents"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["openingBalanceCents"]}</p>}
            </div>
          )}

          {!isEdit && isCard && (
            <>
              <div>
                <label htmlFor="account-credit-limit" className="mb-1 block text-sm font-medium text-gray-700">Limite do cartão</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">R$</span>
                  <input
                    id="account-credit-limit"
                    type="text"
                    inputMode="numeric"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    placeholder="0,00"
                    className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                {creditLimit && <p className="mt-1 text-xs text-gray-500">= {formatCents(parseBRLToCents(creditLimit))}</p>}
                {fieldErrors["creditLimitCents"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["creditLimitCents"]}</p>}
              </div>

              <div className="flex gap-3">
                <div className="flex-1">
                  <label htmlFor="account-closing-day" className="mb-1 block text-sm font-medium text-gray-700">Dia de fechamento</label>
                  <input
                    id="account-closing-day"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={31}
                    value={closingDay}
                    onChange={(e) => setClosingDay(e.target.value)}
                    placeholder="20"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  {fieldErrors["closingDay"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["closingDay"]}</p>}
                </div>
                <div className="flex-1">
                  <label htmlFor="account-due-day" className="mb-1 block text-sm font-medium text-gray-700">Dia de vencimento</label>
                  <input
                    id="account-due-day"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={31}
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    placeholder="5"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  {fieldErrors["dueDay"] && <p className="mt-1 text-xs text-red-600">{fieldErrors["dueDay"]}</p>}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Salvando..." : isEdit ? "Salvar alterações" : "Criar conta"}
          </button>
        </form>
      </div>
    </>
  );
}

interface ArchiveButtonProps {
  id: string;
  onRefresh: () => void;
  disabled?: boolean;
}

export function ArchiveButton({ id, onRefresh, disabled }: ArchiveButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleArchive() {
    if (!confirm("Arquivar esta conta? Ela ficará oculta da lista principal.")) return;
    setLoading(true);
    setError(null);
    try {
      const payload: ArchivePayload = { id };
      const res = await archiveAccount(payload);
      if (res.ok) {
        onRefresh();
      } else {
        setError(res.error.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <span>
      {error && <span className="mr-2 text-xs text-red-500">{error}</span>}
      <button
        type="button"
        onClick={handleArchive}
        disabled={loading || disabled}
        className="text-xs text-gray-400 underline hover:text-gray-600 disabled:opacity-50"
      >
        {loading ? "Arquivando..." : "Arquivar"}
      </button>
    </span>
  );
}
```

- [ ] **Step 2: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 3: Commit**

```bash
git add components/AccountFormSheet.tsx
git commit -m "feat(fase3): AccountFormSheet com campos de cartão (limite/fechamento/vencimento)"
```

---

### Task 16: `AccountCard` mostra fatura/limite/dias + tela Contas separa cartões

**Files:**
- Modify: `components/AccountCard.tsx`
- Modify: `app/(app)/contas/page.tsx`

**Interfaces:**
- Consumes: `AccountWithBalance` com derivados de cartão (Task 14); `getCardDerived` (Task 13); `matureCardInvoices` (Task 9).
- Produces: `AccountCard` renderiza bloco de cartão (fatura atual, limite usado, dias) e link p/ `/contas/[id]`; `contas/page.tsx` matura faturas, mescla derivados e separa "Ativos" × "Cartões".

- [ ] **Step 1: Reescrever `components/AccountCard.tsx`**

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AccountType } from "@prisma/client";
import type { AccountWithBalance } from "@/lib/data/accounts";
import { formatCents } from "@/lib/money";
import { AccountFormSheet, ArchiveButton } from "@/components/AccountFormSheet";

const TYPE_LABELS: Record<AccountType, string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CASH: "Dinheiro",
  CREDIT_CARD: "Cartão de crédito",
};

interface AccountCardProps {
  account: AccountWithBalance;
}

export function AccountCard({ account }: AccountCardProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const isCard = account.type === "CREDIT_CARD";

  return (
    <>
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-base font-semibold text-gray-900">{account.name}</span>
              {account.archived && (
                <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">Arquivada</span>
              )}
            </div>
            <span className="text-xs text-gray-500">{TYPE_LABELS[account.type]}</span>
          </div>

          {isCard ? (
            <div className="shrink-0 text-right">
              <div className="text-xs text-gray-500">Fatura atual</div>
              <div className="text-xl font-bold text-red-600">{formatCents(account.currentInvoiceCents ?? 0)}</div>
            </div>
          ) : (
            <span className={`shrink-0 text-xl font-bold ${account.balanceCents < 0 ? "text-red-600" : "text-gray-900"}`}>
              {formatCents(account.balanceCents)}
            </span>
          )}
        </div>

        {isCard && (
          <div className="mt-3 space-y-1 text-xs text-gray-600">
            {account.creditLimitCents != null && (
              <div className="flex items-center justify-between">
                <span>Limite usado</span>
                <span className="tabular-nums">
                  {formatCents(account.creditUsedCents ?? 0)} / {formatCents(account.creditLimitCents)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-gray-500">
              <span>
                {account.daysToClosing != null ? `Fecha em ${account.daysToClosing}d` : "—"}
                {" · "}
                {account.daysToDue != null ? `Vence em ${account.daysToDue}d` : "—"}
              </span>
              <Link href={`/contas/${account.id}`} className="text-blue-600 underline hover:text-blue-800">
                Faturas →
              </Link>
            </div>
          </div>
        )}

        {!account.archived && (
          <div className="mt-3 flex items-center gap-3 border-t border-gray-100 pt-3">
            <button type="button" onClick={() => setEditOpen(true)} className="text-xs text-blue-600 underline hover:text-blue-800">
              Editar
            </button>
            <ArchiveButton id={account.id} onRefresh={() => router.refresh()} />
          </div>
        )}
      </div>

      <AccountFormSheet editId={account.id} editName={account.name} open={editOpen} onClose={() => setEditOpen(false)} />
    </>
  );
}
```

- [ ] **Step 2: Reescrever `app/(app)/contas/page.tsx`**

```tsx
import { requireWorkspace } from "@/lib/workspace";
import { getAccountsWithBalance, type AccountWithBalance } from "@/lib/data/accounts";
import { getCardDerived } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { AccountCard } from "@/components/AccountCard";
import { NovaContaButton } from "@/components/NovaContaButton";

export default async function ContasPage() {
  const ctx = await requireWorkspace();
  await matureCardInvoices(ctx.workspaceId);

  const [accounts, cardDerived] = await Promise.all([
    getAccountsWithBalance(ctx.workspaceId),
    getCardDerived(ctx.workspaceId),
  ]);

  const enriched: AccountWithBalance[] = accounts.map((a) => ({ ...a, ...(cardDerived.get(a.id) ?? {}) }));

  const active = enriched.filter((a) => !a.archived);
  const archived = enriched.filter((a) => a.archived);
  const assets = active.filter((a) => a.type !== "CREDIT_CARD");
  const cards = active.filter((a) => a.type === "CREDIT_CARD");

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Contas</h1>
        <NovaContaButton />
      </div>

      {active.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma conta ainda. Crie a primeira!</p>
      ) : (
        <div className="flex flex-col gap-6">
          {assets.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-medium text-gray-500">Ativos</h2>
              <ul className="flex flex-col gap-3">
                {assets.map((account) => (
                  <li key={account.id}><AccountCard account={account} /></li>
                ))}
              </ul>
            </section>
          )}
          {cards.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-medium text-gray-500">Cartões</h2>
              <ul className="flex flex-col gap-3">
                {cards.map((account) => (
                  <li key={account.id}><AccountCard account={account} /></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer select-none text-sm font-medium text-gray-500 hover:text-gray-700">
            Arquivadas ({archived.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {archived.map((account) => (
              <li key={account.id}><AccountCard account={account} /></li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 4: Commit**

```bash
git add components/AccountCard.tsx app/(app)/contas/page.tsx
git commit -m "feat(fase3): tela Contas mostra fatura/limite/dias e separa cartões"
```

---

### Task 17: Quick-add com conta de cartão + parcelamento

**Files:**
- Modify: `app/(app)/layout.tsx:28` (passar `type` das contas)
- Modify: `components/QuickAddSheet.tsx`
- Modify: `test/ui/quickadd.test.tsx`

**Interfaces:**
- Consumes: `createTransaction` com `installments` (Task 11).
- Produces: `QuickAddSheet` mostra "Parcelar em N×" quando conta = cartão e tipo = despesa; envia `installments`.

- [ ] **Step 1: Passar `type` no layout (`app/(app)/layout.tsx:28`)**

```tsx
  const accounts = rawAccounts.map((a) => ({ id: a.id, name: a.name, type: a.type }));
```

- [ ] **Step 2: Atualizar o teste `test/ui/quickadd.test.tsx`**

Trocar a constante `ACCOUNTS` (linha 23) para incluir `type` e adicionar um cartão; e acrescentar um teste de parcelamento. Substituir as linhas 22-26 por:

```ts
// ---- helpers ----
const ACCOUNTS = [
  { id: "acc_1", name: "Conta Teste", type: "CHECKING" as const },
  { id: "card_1", name: "Nubank", type: "CREDIT_CARD" as const },
];
const EXPENSE_CATS = [{ id: "cat_1", name: "Alimentação", icon: null, color: null }];
const INCOME_CATS = [{ id: "cat_2", name: "Salário", icon: null, color: null }];
const WS = "ws_test";
```

Acrescentar, depois do teste existente (antes do fechamento do `describe`), um novo teste:

```ts
  it("mostra parcelas só p/ cartão+despesa e envia installments", async () => {
    const { createTransaction } = await import("@/lib/actions/transactions");

    render(<SheetWrapper />);
    await waitFor(() => expect(screen.getByText("Salvar")).toBeInTheDocument());

    // valor 100,00
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getAllByRole("button", { name: "0" })[0]);

    // sem cartão selecionado, não há seletor de parcelas
    expect(screen.queryByLabelText("Parcelas")).not.toBeInTheDocument();

    // seleciona o cartão → aparece o seletor de parcelas
    fireEvent.click(screen.getByRole("button", { name: "Nubank" }));
    fireEvent.click(screen.getByRole("button", { name: "Alimentação" }));
    const parc = await screen.findByLabelText("Parcelas");
    fireEvent.change(parc, { target: { value: "3" } });

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "card_1", type: "EXPENSE", installments: 3 }),
      );
    });
  });
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm test -- test/ui/quickadd.test.tsx`
Expected: FAIL — `AccountOption` não tem `type` (erro de tipo) e não existe seletor "Parcelas".

- [ ] **Step 4: Implementar — editar `components/QuickAddSheet.tsx`**

Adicionar import de `AccountType` (linha 1-12 área de imports):

```tsx
import type { AccountType } from "@prisma/client";
```

Trocar a interface `AccountOption` (linhas 16-19):

```tsx
interface AccountOption {
  id: string;
  name: string;
  type: AccountType;
}
```

Adicionar estado de parcelas junto aos demais (após a linha 53, `const [date, ...]`):

```tsx
  const [installments, setInstallments] = useState(1);
```

Logo após `const categories = ...` (linha 56), derivar o cartão selecionado:

```tsx
  const selectedAccount = accounts.find((a) => a.id === accountId);
  const isCard = selectedAccount?.type === "CREDIT_CARD" && type === "EXPENSE";
```

No `useEffect` de abertura, resetar parcelas — adicionar `setInstallments(1);` junto aos resets (após `setType("EXPENSE");`, linha ~62):

```tsx
    setInstallments(1);
```

Resetar parcelas quando deixa de ser cartão/despesa — trocar os dois toggles de tipo (linhas 169 e 180) para também resetar parcelas:

```tsx
              onClick={() => { setType("EXPENSE"); setCategoryId(""); }}
```
```tsx
              onClick={() => { setType("INCOME"); setCategoryId(""); setInstallments(1); }}
```

E nos chips de conta (linha 227), resetar parcelas ao trocar de conta:

```tsx
                  onClick={() => { setAccountId(acc.id); setInstallments(1); }}
```

Atualizar o generic do `useMutation` (linhas 79-83) para incluir `installments`:

```tsx
  const mutation = useMutation<
    ActionResult<{ id: string }>,
    Error,
    { accountId: string; categoryId: string; type: TxType; amountCents: number; date: string; installments?: number }
  >({
```

Atualizar `handleSubmit` (linha 132) para enviar `installments` quando for cartão:

```tsx
    mutation.mutate({ accountId, categoryId, type, amountCents, date, installments: isCard ? installments : undefined });
```

Adicionar o bloco de UI de parcelas — inserir logo após o bloco "Account chips" (depois da `</div>` que fecha a linha 238, antes do bloco "Date" na linha 240):

```tsx
          {/* Installments (cartão + despesa) */}
          {isCard && (
            <div className="mt-4">
              <label htmlFor="qa-installments" className="mb-1 block text-xs font-medium text-zinc-500">Parcelas</label>
              <select
                id="qa-installments"
                aria-label="Parcelas"
                value={installments}
                onChange={(e) => setInstallments(Number(e.target.value))}
                className="rounded-lg border border-zinc-200 px-3 py-2 text-sm"
              >
                {Array.from({ length: 36 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n === 1 ? "À vista" : `${n}×`}</option>
                ))}
              </select>
            </div>
          )}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npm test -- test/ui/quickadd.test.tsx`
Expected: PASS.

- [ ] **Step 6: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK (o layout passa `type`, `AccountOption` exige `type`).
Run: `npm run build` — Expected: OK.

- [ ] **Step 7: Commit**

```bash
git add app/(app)/layout.tsx components/QuickAddSheet.tsx test/ui/quickadd.test.tsx
git commit -m "feat(fase3): quick-add com cartão + parcelamento inline"
```

---

### Task 18: Tela de detalhe do cartão `/contas/[id]` + pagar fatura

**Files:**
- Create: `app/(app)/contas/[id]/page.tsx`
- Create: `components/InvoicePayButton.tsx`

**Interfaces:**
- Consumes: `getCardInvoices` (Task 13); `getAccountsWithBalance` (Task 14); `matureCardInvoices` (Task 9); `payCardInvoice` (Task 12); `formatCents`.
- Produces: rota RSC com faturas (status, mês, fechamento, vencimento, total) e botão "Pagar fatura" (client) por fatura não paga.

- [ ] **Step 1: Implementar `components/InvoicePayButton.tsx`**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { payCardInvoice } from "@/lib/actions/cardInvoices";
import { formatCents } from "@/lib/money";

interface AssetOption { id: string; name: string }

export function InvoicePayButton({
  invoiceId,
  totalCents,
  assetAccounts,
}: {
  invoiceId: string;
  totalCents: number;
  assetAccounts: AssetOption[];
}) {
  const router = useRouter();
  const [fromAccountId, setFromAccountId] = useState(assetAccounts[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    if (!fromAccountId) { setError("Selecione a conta de origem."); return; }
    if (!confirm(`Pagar ${formatCents(totalCents)} desta fatura?`)) return;
    setBusy(true);
    setError(null);
    const res = await payCardInvoice({ invoiceId, fromAccountId });
    setBusy(false);
    if (!res.ok) { setError(res.error.message); return; }
    router.refresh();
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select
        value={fromAccountId}
        onChange={(e) => setFromAccountId(e.target.value)}
        aria-label="Conta de origem do pagamento"
        className="rounded-lg border border-gray-300 px-2 py-1 text-sm"
      >
        {assetAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button
        type="button"
        onClick={pay}
        disabled={busy || assetAccounts.length === 0}
        className="rounded-lg bg-amber-600 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Pagando…" : "Pagar fatura"}
      </button>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </div>
  );
}
```

- [ ] **Step 2: Implementar `app/(app)/contas/[id]/page.tsx`**

```tsx
import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/workspace";
import { getAccountsWithBalance } from "@/lib/data/accounts";
import { getCardInvoices } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { InvoicePayButton } from "@/components/InvoicePayButton";
import { formatCents } from "@/lib/money";

const STATUS_LABEL: Record<"OPEN" | "CLOSED" | "PAID", string> = {
  OPEN: "Aberta",
  CLOSED: "Fechada",
  PAID: "Paga",
};

const FMT = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

export default async function CartaoDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireWorkspace();
  await matureCardInvoices(ctx.workspaceId);

  const [accounts, invoices] = await Promise.all([
    getAccountsWithBalance(ctx.workspaceId),
    getCardInvoices(ctx.workspaceId, id),
  ]);

  const account = accounts.find((a) => a.id === id);
  if (!account || account.type !== "CREDIT_CARD") notFound();

  const assetAccounts = accounts
    .filter((a) => a.type !== "CREDIT_CARD" && !a.archived)
    .map((a) => ({ id: a.id, name: a.name }));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">{account.name}</h1>

      {invoices.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma fatura ainda. Lance uma compra no cartão.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {invoices.map((inv) => (
            <li key={inv.id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-base font-semibold text-gray-900">{inv.month}</div>
                  <div className="text-xs text-gray-500">
                    Fecha {FMT.format(inv.closingDate)} · Vence {FMT.format(inv.dueDate)} · {STATUS_LABEL[inv.status]}
                  </div>
                </div>
                <div className="text-lg font-bold tabular-nums text-gray-900">{formatCents(inv.totalCents)}</div>
              </div>
              {inv.status !== "PAID" && inv.totalCents > 0 && (
                <InvoicePayButton invoiceId={inv.id} totalCents={inv.totalCents} assetAccounts={assetAccounts} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK (rota dinâmica `/contas/[id]` compila).

- [ ] **Step 4: Commit**

```bash
git add "app/(app)/contas/[id]/page.tsx" components/InvoicePayButton.tsx
git commit -m "feat(fase3): tela de detalhe do cartão (faturas) + pagar fatura"
```

---

### Task 19: Dashboard — "Próximas faturas"

**Files:**
- Create: `components/UpcomingInvoicesCard.tsx`
- Modify: `app/(app)/dashboard/page.tsx`

**Interfaces:**
- Consumes: `getUpcomingInvoices` (Task 13); `matureCardInvoices` (Task 9); `formatCents`.
- Produces: card "Próximas faturas" abaixo de "Próximas contas".

- [ ] **Step 1: Implementar `components/UpcomingInvoicesCard.tsx`**

```tsx
import { formatCents } from "@/lib/money";

interface Item { id: string; dueDate: Date; cardName: string; month: string; totalCents: number }

const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });

export function UpcomingInvoicesCard({ items }: { items: Item[] }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Próximas faturas</p>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma fatura a vencer.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between py-2 text-sm">
              <span className="text-gray-600">{DAY.format(it.dueDate)} · {it.cardName} ({it.month})</span>
              <span className="font-medium tabular-nums text-red-600">−{formatCents(it.totalCents)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Editar `app/(app)/dashboard/page.tsx`**

Adicionar imports (após a linha 12):

```tsx
import { getUpcomingInvoices } from "@/lib/data/cardInvoices";
import { matureCardInvoices } from "@/lib/cardInvoice/generate";
import { UpcomingInvoicesCard } from "@/components/UpcomingInvoicesCard";
```

Adicionar a maturação após `generateDueOccurrences` (linha 16):

```tsx
  await generateDueOccurrences(ctx.workspaceId);
  await matureCardInvoices(ctx.workspaceId);
```

Adicionar `getUpcomingInvoices` ao `Promise.all` (linhas 18-25):

```tsx
  const [balance, projection, cashflow, spend, upcoming, pending, upcomingInvoices] = await Promise.all([
    getBalanceWithForecast(ctx.workspaceId),
    getProjection(ctx.workspaceId),
    getCashflow(ctx.workspaceId),
    getCategorySpend(ctx.workspaceId),
    getUpcoming(ctx.workspaceId),
    getPendingToConfirm(ctx.workspaceId),
    getUpcomingInvoices(ctx.workspaceId),
  ]);
```

Renderizar o novo card logo após `<UpcomingCard items={upcoming} />` (linha 37):

```tsx
      <UpcomingCard items={upcoming} />
      <UpcomingInvoicesCard items={upcomingInvoices} />
```

- [ ] **Step 3: Verificar tipos e build**

Run: `npx tsc --noEmit` — Expected: OK.
Run: `npm run build` — Expected: OK.

- [ ] **Step 4: Rodar a suíte inteira**

Run: `npm test`
Expected: PASS (todos os arquivos, incluindo os novos e os pré-existentes).

- [ ] **Step 5: Commit**

```bash
git add components/UpcomingInvoicesCard.tsx app/(app)/dashboard/page.tsx
git commit -m "feat(fase3): dashboard mostra Próximas faturas"
```

---

## PARTE I — Fechamento

### Task 20: Gate final + checklist de smoke

**Files:**
- Modify: `README.md` (checklist de smoke da Fase 3)

- [ ] **Step 1: Rodar o gate completo**

Run: `npm test` — Expected: toda a suíte verde.
Run: `npx tsc --noEmit` — Expected: 0 erro.
Run: `npm run build` — Expected: build sem erro (ESLint `no-explicit-any` incluído).

- [ ] **Step 2: Adicionar checklist de smoke manual ao `README.md`**

Acrescentar uma seção (espelhando o checklist da Fase 2 já presente no README):

```markdown
### Smoke manual — Fase 3 (Cartão)

- [ ] Criar conta tipo "Cartão de crédito" com limite, dia de fechamento e vencimento.
- [ ] Lançar despesa no cartão pelo quick-add → conferir que cai na fatura do mês certo (data × fechamento).
- [ ] Comprar parcelado (ex: 3×) → 3 parcelas em faturas de meses consecutivos; soma = total.
- [ ] Tela Contas: cartão mostra "Fatura atual", "Limite usado" e dias pro fechamento/vencimento.
- [ ] `/contas/[id]`: faturas listadas (Aberta/Fechada/Paga); "Pagar fatura" baixa o devido e marca Paga.
- [ ] Dashboard: "Próximas faturas" lista as faturas a vencer; "Disponível" desconta o devido do cartão (parcelas futuras NÃO descontam).
- [ ] Polish: ConfirmBanner e Recorrências aceitam valor em reais; `?status=BOGUS` em Lançamentos não quebra (cai em Confirmados).
```

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs(fase3): checklist de smoke manual da Fase 3"
```

- [ ] **Step 4: Finalização**

Usar a skill `superpowers:finishing-a-development-branch` para decidir merge/PR. Confirmar que o smoke manual ficou pendente pro usuário (subagents não navegam no browser).

---

## Self-Review (preenchido pelo autor do plano)

**Spec coverage:**
- §1 decisões (escopo, projeção, entrada, devido) → Tasks 11, 13, 14, 17, 19. ✔
- §2 arquitetura (camadas, invariantes) → respeitada em todas as tasks. ✔
- §3 fatura & devido (roteamento, status CLEARED, devido, segregação, cashflow) → Tasks 5, 11, 13, 14. ✔ (cashflow/categoria incluem cartão por competência; nada a mudar pois `getCashflow`/`getCategorySpend` já somam por data sem filtrar tipo de conta — comportamento desejado D4. `getCashflow` já filtra `type IN ('INCOME','EXPENSE')`, então o TRANSFER de pagamento não é despesa nova → invariante §7 já satisfeita; nenhuma task precisa alterar `getCashflow`.)
- §4 geração/maturação → Task 9 (+ disparo nas Tasks 16, 18, 19). ✔
- §5 criar/editar conta cartão → Tasks 7, 8, 15. ✔
- §6 quick-add + parcelamento → Tasks 10, 11, 17. ✔
- §7 pagar fatura → Task 12 (+ UI Task 18). ✔
- §8 UI Contas + detalhe → Tasks 16, 18. ✔
- §9 dashboard próximas faturas → Tasks 13, 19. ✔
- §10 polish (4 itens) → Tasks 1, 2, 3, 4. ✔
- §11 testes (domínio, integração, inverter validação, isolamento, gate) → Tasks 5, 6, 7, 9, 11, 12, 13, 14, 17 + gate em cada task. ✔
- §13 critério de pronto → Task 20 (smoke). ✔

**Placeholder scan:** nenhum "TBD/TODO/etc."; todo step de código tem o código.

**Type consistency:** `ensureInvoiceForPurchaseWith(db, ws, {id,closingDay,dueDay}, date)`, `summarizeCard(invoices, currentBillingMonth)`, `cardDerivedWith(db, ws, cards[])`, `CardDerived` (`currentInvoiceCents/invoiceDueCents/creditUsedCents/daysToClosing/daysToDue`), `AccountWithBalance` estendido, `payCardInvoice({invoiceId, fromAccountId})`, `createTransaction({..., installments?})` — nomes batem entre tasks produtoras e consumidoras.

**Observação sobre `getConsolidatedBalance`:** verificar se há outros consumidores (`grep -rn getConsolidatedBalance lib app test`); a Task 14 o mantém com a mesma assinatura `{ consolidado, disponivel }`, então consumidores não quebram.
