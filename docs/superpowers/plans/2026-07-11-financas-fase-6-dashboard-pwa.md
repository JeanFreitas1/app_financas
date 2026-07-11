# Fase 6 — Dashboard + PWA (fase final) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o MVP: app instalável (PWA/Serwist), offline básico, dark mode com toggle, polish mobile (safe-areas, WorkspaceSwitcher, hub Mais, Perfil com Sair), drill-down do donut e quitação das 12 dívidas técnicas visíveis ao usuário.

**Architecture:** Mantém as camadas travadas das Fases 1–5 (domínio puro → núcleo `*With(db, ws)` → `defineAction` → `lib/data/*` → UI). PWA via `@serwist/next` (network-first pelas `defaultCache`; RSC segue fonte única da verdade, cache é efeito colateral). Dark mode por tokens semânticos (CSS vars + classe `.dark` no `<html>`, cookie `theme`), não por sweep de `dark:`.

**Tech Stack:** Next 15.5.19 (App Router, RSC), React 19.2.7, Tailwind v4 (`@theme inline`), Prisma 6.19.3 + RLS, Auth.js (next-auth 5.0.0-beta.31), Recharts 3.8.1, Vitest 3.2.6 (+ testcontainers p/ actions/data, jsdom+RTL p/ componentes), **novo:** serwist 9.5.11 + @serwist/next 9.5.11.

## Global Constraints

- **Gate de TODA task de código (nesta ordem): `npm test` → `npx tsc --noEmit` → `npm run build`. Os três com 0 erro.** (`npm test` sobe testcontainers; demora alguns minutos no Windows — normal.)
- Versões pinadas **exatas** (sem caret): instalar com `npm install --save-exact`.
- Dinheiro = **centavos inteiros**; conversão reais↔centavos só na borda da UI (`reaisToCents`/`formatCents`/`centsToReais` de `lib/money.ts`).
- **Nunca `any`** — `@typescript-eslint/no-explicit-any` é ERRO no build.
- `$queryRaw` fura a tenant extension → SQL bruto leva `workspaceId` explícito (nenhuma task nova cria SQL bruto).
- `findUnique`/`update`/`delete` by-id dependem da RLS dentro de `withWorkspace` — não adicionar `where: { workspaceId }` manual nesses casos.
- **Matcher com `formatCents`:** o output usa NBSP (` `) entre "R$" e o número. Em asserts, normalizar: `recebido.replace(/ /g, " ")` ou usar NBSP na string esperada. (Lição da Fase 5.)
- Testes jsdom: primeira linha do arquivo `// @vitest-environment jsdom`; sempre `afterEach(() => cleanup())` (RTL não auto-limpa neste setup).
- Execução **direto na `main`**, um commit por task (mensagens no padrão do repo: `feat(fase6): …`, `fix(fase6): …`, `test(fase6): …`, `docs(fase6): …`).
- **Sem migration** — Fase 6 não toca `prisma/schema.prisma`.
- Mensagens de erro **exatas** (usadas em testes): `"Sem conexão. Tente novamente."`, `"Pai deve ser do mesmo tipo"`, `"Categoria não pode ser pai dela mesma ou de um ancestral"`.
- PowerShell 5.1 não tem `&&` — rodar os comandos do gate um a um.

## Mapa de arquivos (visão geral)

**Novos:** `components/ConfirmDialog.tsx`, `components/ThemeToggle.tsx`, `components/WorkspaceSwitcher.tsx`, `components/OfflineBanner.tsx`, `components/LogoutButton.tsx`, `app/(app)/mais/page.tsx`, `app/(app)/mais/perfil/page.tsx`, `app/~offline/page.tsx`, `app/~offline/retry-button.tsx`, `app/sw.ts`, `app/apple-icon.png`, `lib/actions/logout.ts`, `lib/client/callAction.ts`, `lib/client/clearSwCaches.ts`, `lib/data/sinkingFunds.ts` (+1 função), `lib/domain/categoryTree.ts` (+1 função).

**Modificados:** `lib/actions/categories.ts`, `lib/data/cardInvoices.ts`, `lib/auth.ts`, `app/(app)/mais/caixinhas/page.tsx`, `components/InvoicePayButton.tsx`, `components/AccountFormSheet.tsx`, `components/QuickAddSheet.tsx`, `components/BudgetManager.tsx`, `components/CategoryManager.tsx`, `components/CategoryDonut.tsx`, `components/BottomNav.tsx`, `components/ConfirmBanner.tsx`, `components/SinkingFundManager.tsx`, `components/RecurringManager.tsx`, demais componentes (sweep de tokens), `app/layout.tsx`, `app/(app)/layout.tsx`, `app/globals.css`, `next.config.ts`, `tsconfig.json`, `.gitignore`, `package.json`, `README.md`.

**Ordem das tasks** (dependências): 1–8 independentes entre si; 9 (tokens) antes de 10–16 (componentes novos nascem token-native); 10 (ThemeToggle) antes de 13 (Perfil); 13 (Perfil) antes de 14 (hub linka /mais/perfil); 15 (Serwist) antes do smoke offline; 16 usa tokens; 17 fecha.

---

### Task 1: Categorias — promoção a raiz + validação de pai (tipo e ciclo)

Dívidas 3 e 4. `updateCategory` usa `parentId ?? c.parentId` e engole `null` (impossível promover subcategoria a raiz); `createCategory`/`updateCategory` não validam que o pai é do mesmo `type` nem barram ciclo de reparent (só a UI barra — e a UI só exclui o próprio nó, não os descendentes).

**Files:**
- Modify: `lib/domain/categoryTree.ts` (adicionar `wouldCreateCycle`)
- Modify: `lib/actions/categories.ts:10-33`
- Test: `test/actions/categories.test.ts` (append)

**Interfaces:**
- Consumes: `defineAction` (existente), `updateCategorySchema` com `parentId: z.string().nullish()` (existente, não muda).
- Produces: `wouldCreateCycle(categories: CategoryRef[], id: string, newParentId: string): boolean` com `export type CategoryRef = { id: string; parentId: string | null }` em `lib/domain/categoryTree.ts`. Erros exatos: `"Pai deve ser do mesmo tipo"` e `"Categoria não pode ser pai dela mesma ou de um ancestral"`.

- [ ] **Step 1: Escrever os testes que falham**

Append ao `describe` existente em `test/actions/categories.test.ts` (o arquivo já tem o mock de `requireWorkspace` e o `beforeEach` com `seedTwoWorkspaces` — importar também `updateCategory` no import existente de `../../lib/actions/categories`):

```ts
  it("promove subcategoria a raiz com parentId: null", async () => {
    const parent = await createCategory({ name: "Casa", type: "EXPENSE" });
    if (!parent.ok) throw new Error("Expected ok");
    const child = await createCategory({ name: "Luz", type: "EXPENSE", parentId: parent.data.id });
    if (!child.ok) throw new Error("Expected ok");

    const res = await updateCategory({ id: child.data.id, parentId: null });
    expect(res.ok).toBe(true);

    const row = await withWorkspace(WS_A, (db) => db.category.findUnique({ where: { id: child.data.id } }));
    expect(row?.parentId).toBeNull();
  });

  it("parentId ausente (undefined) mantém o pai atual", async () => {
    const parent = await createCategory({ name: "Casa2", type: "EXPENSE" });
    if (!parent.ok) throw new Error("Expected ok");
    const child = await createCategory({ name: "Água", type: "EXPENSE", parentId: parent.data.id });
    if (!child.ok) throw new Error("Expected ok");

    const res = await updateCategory({ id: child.data.id, name: "Água e esgoto" });
    expect(res.ok).toBe(true);

    const row = await withWorkspace(WS_A, (db) => db.category.findUnique({ where: { id: child.data.id } }));
    expect(row?.parentId).toBe(parent.data.id);
  });

  it("rejeita pai de type divergente no create e no update", async () => {
    const income = await createCategory({ name: "Salário X", type: "INCOME" });
    if (!income.ok) throw new Error("Expected ok");

    const created = await createCategory({ name: "Mercado", type: "EXPENSE", parentId: income.data.id });
    expect(created.ok).toBe(false);
    if (created.ok) throw new Error("Expected fail");
    expect(created.error.message).toBe("Pai deve ser do mesmo tipo");

    const expense = await createCategory({ name: "Mercado", type: "EXPENSE" });
    if (!expense.ok) throw new Error("Expected ok");
    const updated = await updateCategory({ id: expense.data.id, parentId: income.data.id });
    expect(updated.ok).toBe(false);
    if (updated.ok) throw new Error("Expected fail");
    expect(updated.error.message).toBe("Pai deve ser do mesmo tipo");
  });

  it("rejeita ciclo: self-parent e reparent para descendente", async () => {
    const a = await createCategory({ name: "A", type: "EXPENSE" });
    if (!a.ok) throw new Error("Expected ok");
    const b = await createCategory({ name: "B", type: "EXPENSE", parentId: a.data.id });
    if (!b.ok) throw new Error("Expected ok");

    const self = await updateCategory({ id: a.data.id, parentId: a.data.id });
    expect(self.ok).toBe(false);
    if (self.ok) throw new Error("Expected fail");
    expect(self.error.message).toBe("Categoria não pode ser pai dela mesma ou de um ancestral");

    const cycle = await updateCategory({ id: a.data.id, parentId: b.data.id });
    expect(cycle.ok).toBe(false);
    if (cycle.ok) throw new Error("Expected fail");
    expect(cycle.error.message).toBe("Categoria não pode ser pai dela mesma ou de um ancestral");
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/actions/categories.test.ts`
Expected: FAIL — "promove subcategoria a raiz" (recebe `parentId` do pai, não `null`), "type divergente" e "ciclo" (recebem `ok: true`). "parentId ausente" pode passar (comportamento atual coincide) — ok.

- [ ] **Step 3: Implementar**

Em `lib/domain/categoryTree.ts`, append no fim do arquivo:

```ts
export type CategoryRef = { id: string; parentId: string | null };

/** true se setar `newParentId` como pai de `id` criaria ciclo (self ou descendente virando pai). */
export function wouldCreateCycle(categories: CategoryRef[], id: string, newParentId: string): boolean {
  const parentById = new Map(categories.map((c) => [c.id, c.parentId]));
  let cursor: string | null | undefined = newParentId;
  while (cursor != null) {
    if (cursor === id) return true;
    cursor = parentById.get(cursor);
  }
  return false;
}
```

Em `lib/actions/categories.ts`, substituir `createCategory` e `updateCategory` por:

```ts
import { wouldCreateCycle } from "../domain/categoryTree";

export const createCategory = defineAction(createCategorySchema, async (db, _ctx, input) => {
  if (input.parentId) {
    const p = await db.category.findUnique({ where: { id: input.parentId } });
    if (!p) throw new Error("Categoria pai inválida");
    if (p.type !== input.type) throw new Error("Pai deve ser do mesmo tipo");
  }
  return db.category.create({
    data: {
      name: input.name,
      type: input.type,
      parentId: input.parentId ?? null,
      icon: input.icon ?? null,
      color: input.color ?? null,
    },
  });
});

export const updateCategory = defineAction(updateCategorySchema, async (db, _ctx, input) => {
  const c = await db.category.findUnique({ where: { id: input.id } });
  if (!c) throw new Error("Categoria não encontrada");
  if (input.parentId != null) {
    const p = await db.category.findUnique({ where: { id: input.parentId } });
    if (!p) throw new Error("Categoria pai inválida");
    if (p.type !== c.type) throw new Error("Pai deve ser do mesmo tipo");
    const all = await db.category.findMany({ select: { id: true, parentId: true } });
    if (wouldCreateCycle(all, input.id, input.parentId)) {
      throw new Error("Categoria não pode ser pai dela mesma ou de um ancestral");
    }
  }
  return db.category.update({
    where: { id: input.id },
    data: {
      name: input.name ?? c.name,
      // padrão Fase 2: undefined = "não mexer"; null = promover a raiz
      parentId: input.parentId === undefined ? c.parentId : input.parentId,
    },
  });
});
```

(O `import { wouldCreateCycle }` entra junto dos imports existentes no topo do arquivo.)

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/actions/categories.test.ts`
Expected: PASS (7 testes: 3 existentes + 4 novos).

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 6: Commit**

```bash
git add lib/domain/categoryTree.ts lib/actions/categories.ts test/actions/categories.test.ts
git commit -m "fix(fase6): updateCategory promove a raiz (parentId null) + valida pai do mesmo tipo e ciclo de reparent"
```

---

### Task 2: Cartão — clamp de `daysToClosing`, regressão de "próximas faturas" e `step={1}`

Dívidas 6, 7 e 9. **Achado do planejamento:** o filtro `dueDate >= hoje` de `getUpcomingInvoices` **já existe** desde a Fase 3 (`lib/data/cardInvoices.ts:107`) — a dívida 6 vira teste de regressão (esperado passar de primeira). `daysToClosing` (`lib/data/cardInvoices.ts:66`) pode ficar negativo quando o usuário muda o `closingDay` do cartão e a fatura corrente ficou com `closingDate` no passado → clamp ≥ 0. Inputs de fechamento/vencimento sem `step={1}` aceitam decimal no browser.

**Files:**
- Modify: `lib/data/cardInvoices.ts:66`
- Modify: `components/AccountFormSheet.tsx:222-233` e `:237-248`
- Test: `test/cardInvoice/upcomingAndDerived.test.ts` (create)
- Test: `test/ui/accountFormSheet.test.tsx` (create)

**Interfaces:**
- Consumes: `getUpcomingInvoices(workspaceId)`, `cardDerivedWith(db, workspaceId, cards)` (assinaturas existentes, inalteradas); `todayInSP()` de `lib/validation/_shared`.
- Produces: nenhuma assinatura nova — só comportamento (`daysToClosing >= 0` sempre que não-nulo).

- [ ] **Step 1: Escrever os testes de data (failing p/ clamp; regressão p/ upcoming)**

Criar `test/cardInvoice/upcomingAndDerived.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { getUpcomingInvoices, cardDerivedWith } from "../../lib/data/cardInvoices";
import { todayInSP } from "../../lib/validation/_shared";

let WS_A = "";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
});

const DAY_MS = 86_400_000;

async function makeCard() {
  // closingDay=31 → qualquer dia de hoje cai no mês corrente (effClosing = último dia do mês)
  return withWorkspace(WS_A, (db) =>
    db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 31, dueDay: 10 } }),
  );
}

async function makeInvoice(
  accountId: string,
  month: string,
  closingDate: Date,
  dueDate: Date,
  status: "OPEN" | "CLOSED" | "PAID",
  amountCents: number,
) {
  const inv = await withWorkspace(WS_A, (db) =>
    db.cardInvoice.create({ data: { accountId, month, closingDate, dueDate, status } }),
  );
  await withWorkspace(WS_A, (db) =>
    db.transaction.create({
      data: { accountId, type: "EXPENSE", amountCents, date: closingDate, cardInvoiceId: inv.id },
    }),
  );
  return inv;
}

describe("getUpcomingInvoices (spec-mãe §9: 'a vencer')", () => {
  it("não retorna fatura CLOSED já vencida; retorna a que ainda vence", async () => {
    const card = await makeCard();
    const past = new Date(Date.now() - 10 * DAY_MS);
    const future = new Date(Date.now() + 10 * DAY_MS);

    const overdue = await makeInvoice(card.id, "2020-01", past, past, "CLOSED", 5000);
    const upcoming = await makeInvoice(card.id, "2020-02", past, future, "CLOSED", 7000);

    const rows = await getUpcomingInvoices(WS_A);
    expect(rows.find((r) => r.id === overdue.id)).toBeUndefined();
    const hit = rows.find((r) => r.id === upcoming.id);
    expect(hit).toBeDefined();
    expect(hit?.totalCents).toBe(7000);
  });
});

describe("cardDerivedWith — daysToClosing", () => {
  it("nunca fica negativo (0 = 'fecha hoje'), mesmo com closingDate no passado", async () => {
    const card = await makeCard();
    const month = todayInSP().slice(0, 7); // fatura do ciclo corrente
    const past = new Date(Date.now() - 5 * DAY_MS); // simula closingDay alterado depois da fatura criada
    const future = new Date(Date.now() + 20 * DAY_MS);
    await makeInvoice(card.id, month, past, future, "OPEN", 1000);

    const derived = await withWorkspace(WS_A, (db) =>
      cardDerivedWith(db, WS_A, [{ id: card.id, closingDay: 31, dueDay: 10 }]),
    );
    expect(derived.get(card.id)?.daysToClosing).toBe(0);
  });
});
```

- [ ] **Step 2: Rodar e ver o resultado esperado**

Run: `npm test -- test/cardInvoice/upcomingAndDerived.test.ts`
Expected: `daysToClosing` FAIL (recebe -5 ou -4). `getUpcomingInvoices` PASS (filtro já existe — vira regressão; **não** "corrigir" nada nesse caso).

- [ ] **Step 3: Implementar o clamp**

Em `lib/data/cardInvoices.ts` linha 66, trocar:

```ts
      daysToClosing: currentInv ? Math.ceil((currentInv.closingDate.getTime() - today.getTime()) / DAY_MS) : null,
```

por:

```ts
      daysToClosing: currentInv ? Math.max(0, Math.ceil((currentInv.closingDate.getTime() - today.getTime()) / DAY_MS)) : null,
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/cardInvoice/upcomingAndDerived.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Teste de UI do `step={1}` (failing)**

Criar `test/ui/accountFormSheet.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/accounts", () => ({
  createAccount: vi.fn(async () => ({ ok: true, data: {} })),
  updateAccount: vi.fn(async () => ({ ok: true, data: {} })),
  archiveAccount: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { AccountFormSheet } from "@/components/AccountFormSheet";

afterEach(() => cleanup());

describe("AccountFormSheet — cartão", () => {
  it("inputs de fechamento/vencimento têm step=1 (browser não aceita decimal)", () => {
    render(<AccountFormSheet open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "CREDIT_CARD" } });
    expect(screen.getByLabelText("Dia de fechamento")).toHaveAttribute("step", "1");
    expect(screen.getByLabelText("Dia de vencimento")).toHaveAttribute("step", "1");
  });
});
```

Run: `npm test -- test/ui/accountFormSheet.test.tsx` → Expected: FAIL (atributo ausente).

- [ ] **Step 6: Adicionar `step={1}`**

Em `components/AccountFormSheet.tsx`, nos dois inputs (`#account-closing-day` linha ~225 e `#account-due-day` linha ~240), adicionar a prop `step={1}` logo após `type="number"`.

Run: `npm test -- test/ui/accountFormSheet.test.tsx` → Expected: PASS.

- [ ] **Step 7: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 8: Commit**

```bash
git add lib/data/cardInvoices.ts components/AccountFormSheet.tsx test/cardInvoice/upcomingAndDerived.test.ts test/ui/accountFormSheet.test.tsx
git commit -m "fix(fase6): daysToClosing nunca negativo + step=1 nos dias do cartao + regressao de faturas a vencer"
```

---

### Task 3: Caixinhas — extratos de todas as caixinhas em 1 transação

Dívida 8. `app/(app)/mais/caixinhas/page.tsx:10-14` abre N transações `withWorkspace` (um `getSinkingFundEntries` por fund). Batch: uma função nova que busca todos os entries do espaço em 1 transação e agrupa por fund.

**Files:**
- Modify: `lib/data/sinkingFunds.ts` (adicionar `getSinkingFundEntriesByFund`)
- Modify: `app/(app)/mais/caixinhas/page.tsx`
- Test: `test/sinkingFund/entriesByFund.test.ts` (create)

**Interfaces:**
- Consumes: `withWorkspace`, `getSinkingFundEntries(workspaceId, fundId)` (mantida — ainda usada pelo teste como oráculo de igualdade).
- Produces: `getSinkingFundEntriesByFund(workspaceId: string): Promise<Record<string, SinkingFundEntry[]>>` — entries de TODOS os funds do espaço, `orderBy createdAt desc`, agrupados por `fundId`. Fund sem entries **não** aparece no record (a página preenche `[]`).

- [ ] **Step 1: Escrever o teste (failing: função não existe)**

Criar `test/sinkingFund/entriesByFund.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
}));

import { createSinkingFund, contributeSinkingFund, withdrawSinkingFund } from "../../lib/actions/sinkingFunds";
import { getSinkingFundEntries, getSinkingFundEntriesByFund } from "../../lib/data/sinkingFunds";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("getSinkingFundEntriesByFund", () => {
  it("retorna os mesmos dados que o per-fund, agrupados (fund sem entries fica fora)", async () => {
    const f1 = await createSinkingFund({ name: "IPVA", targetCents: 120000, monthlyContributionCents: 0 });
    if (!f1.ok) throw new Error("Expected ok");
    const f2 = await createSinkingFund({ name: "Seguro", targetCents: 90000, monthlyContributionCents: 0 });
    if (!f2.ok) throw new Error("Expected ok");
    const f3 = await createSinkingFund({ name: "Vazia", targetCents: 10000, monthlyContributionCents: 0 });
    if (!f3.ok) throw new Error("Expected ok");

    await contributeSinkingFund({ id: f1.data.id, amountCents: 5000 });
    await contributeSinkingFund({ id: f1.data.id, amountCents: 3000 });
    await withdrawSinkingFund({ id: f1.data.id, amountCents: 2000 });
    await contributeSinkingFund({ id: f2.data.id, amountCents: 7000 });

    const byFund = await getSinkingFundEntriesByFund(WS_A);

    // igualdade de DADOS com o caminho per-fund (não contagem de round-trips)
    expect(byFund[f1.data.id]).toEqual(await getSinkingFundEntries(WS_A, f1.data.id));
    expect(byFund[f2.data.id]).toEqual(await getSinkingFundEntries(WS_A, f2.data.id));
    expect(byFund[f1.data.id]).toHaveLength(3);
    expect(byFund[f2.data.id]).toHaveLength(1);
    expect(byFund[f3.data.id]).toBeUndefined();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/sinkingFund/entriesByFund.test.ts`
Expected: FAIL — `getSinkingFundEntriesByFund` não é exportada.

- [ ] **Step 3: Implementar**

Append em `lib/data/sinkingFunds.ts`:

```ts
// WRAPPER RSC: extratos de TODAS as caixinhas em 1 transação (evita N+1 no load da página).
export async function getSinkingFundEntriesByFund(
  workspaceId: string,
): Promise<Record<string, SinkingFundEntry[]>> {
  const entries = await withWorkspace(workspaceId, (db) =>
    db.sinkingFundEntry.findMany({ orderBy: { createdAt: "desc" } }),
  );
  const byFund: Record<string, SinkingFundEntry[]> = {};
  for (const e of entries) (byFund[e.fundId] ??= []).push(e);
  return byFund;
}
```

E trocar o corpo de `app/(app)/mais/caixinhas/page.tsx` por:

```tsx
import { requireWorkspace } from "@/lib/workspace";
import { ensureSinkingFundContributions } from "@/lib/sinkingFund/generate";
import { getSinkingFunds, getSinkingFundEntriesByFund } from "@/lib/data/sinkingFunds";
import { SinkingFundManager } from "@/components/SinkingFundManager";

export default async function CaixinhasPage() {
  const ctx = await requireWorkspace();
  await ensureSinkingFundContributions(ctx.workspaceId); // materializa AUTO pendentes no load
  const funds = await getSinkingFunds(ctx.workspaceId);
  const allEntries = await getSinkingFundEntriesByFund(ctx.workspaceId); // 1 transação p/ todos os extratos
  const entriesByFund = Object.fromEntries(funds.map((f) => [f.id, allEntries[f.id] ?? []]));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">Caixinhas</h1>
      <SinkingFundManager funds={funds} entriesByFund={entriesByFund} />
    </div>
  );
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/sinkingFund/entriesByFund.test.ts` → PASS.

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 6: Commit**

```bash
git add lib/data/sinkingFunds.ts app/"(app)"/mais/caixinhas/page.tsx test/sinkingFund/entriesByFund.test.ts
git commit -m "fix(fase6): extratos de caixinhas em 1 transacao (mata N+1 do load da pagina)"
```

---

### Task 4: Bootstrap do 1º login — seed falha ruidosa

Dívida 5. Em `lib/auth.ts:27`, se `seedDefaultCategories` falhar, o erro sobe cru pelo evento `createUser` do Auth.js → 500 opaco no 1º login, e o count-guard (`lib/auth.ts:12-13`) impede re-seed pra sempre (workspace fica sem categorias, silenciosamente). Correção decidida: **falha ruidosa com erro claro** (mensagem explícita + `console.error`); o count-guard de re-seed **permanece**.

**Files:**
- Modify: `lib/auth.ts:27` (envolver o seed)
- Test: `test/auth/bootstrap.test.ts` (append + mock parcial do seed)

**Interfaces:**
- Consumes: `bootstrapPersonalWorkspace(userId)` (assinatura inalterada).
- Produces: em falha de seed, rejeita com `Error` cuja mensagem contém `"categorias padrão do espaço Pessoal"`.

- [ ] **Step 1: Escrever os testes (failing)**

Em `test/auth/bootstrap.test.ts`, adicionar o mock parcial ANTES do import de `lib/auth` (o `vi.mock` é hoisted; colocar após os imports existentes de vitest/basePrisma):

```ts
vi.mock("../../lib/seed/defaultCategories", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../lib/seed/defaultCategories")>();
  return { seedDefaultCategories: vi.fn(mod.seedDefaultCategories) };
});
import { seedDefaultCategories } from "../../lib/seed/defaultCategories";
```

(Adicionar `vi` ao import de vitest da linha 1.) E append no `describe`:

```ts
  it("seeda as 10 categorias padrão no caminho feliz", async () => {
    const u = await basePrisma.user.create({ data: { email: "seedok@example.com" } });
    await bootstrapPersonalWorkspace(u.id);
    const m = await basePrisma.membership.findFirst({ where: { userId: u.id } });
    const count = await basePrisma.category.count({ where: { workspaceId: m!.workspaceId } });
    expect(count).toBe(10);
  });

  it("falha RUIDOSA com erro claro quando o seed quebra (count-guard permanece)", async () => {
    vi.mocked(seedDefaultCategories).mockRejectedValueOnce(new Error("boom"));
    const u = await basePrisma.user.create({ data: { email: "seedfail@example.com" } });
    await expect(bootstrapPersonalWorkspace(u.id)).rejects.toThrow(/categorias padrão do espaço Pessoal/);
    // count-guard: chamada seguinte não re-seeda nem re-lança (workspace já existe)
    await expect(bootstrapPersonalWorkspace(u.id)).resolves.toBeUndefined();
  });
```

Nota: `basePrisma.category.count` usa o client base (sem RLS) — ok em teste, é leitura cross-workspace deliberada.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- test/auth/bootstrap.test.ts`
Expected: "falha RUIDOSA" FAIL — rejeita com `"boom"`, não com a mensagem clara. ("caminho feliz" deve passar — é regressão.)

- [ ] **Step 3: Implementar**

Em `lib/auth.ts`, trocar a linha 27 (`await withWorkspace(ws.id, (db) => seedDefaultCategories(db, ws.id));`) por:

```ts
  try {
    await withWorkspace(ws.id, (db) => seedDefaultCategories(db, ws.id));
  } catch (e) {
    // Falha ruidosa: erro claro no fluxo do 1º login em vez de 500 opaco.
    // O count-guard acima NÃO re-seeda em logins seguintes (decisão da Fase 6).
    console.error("[bootstrap] seed de categorias padrão falhou:", e);
    const detail = e instanceof Error ? e.message : String(e);
    throw new Error(`Falha ao criar as categorias padrão do espaço Pessoal: ${detail}`);
  }
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/auth/bootstrap.test.ts` → PASS (4 testes).

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 6: Commit**

```bash
git add lib/auth.ts test/auth/bootstrap.test.ts
git commit -m "fix(fase6): seed do bootstrap falha ruidoso com erro claro (nao mais 500 opaco no 1o login)"
```

---

### Task 5: `ConfirmDialog` próprio — pagar fatura e arquivar conta sem `confirm()`

Dívida 2. `components/InvoicePayButton.tsx:26` e `components/AccountFormSheet.tsx:279` usam `confirm()` nativo. Criar `ConfirmDialog` reutilizável e usar nos dois. (Os `confirm()` de CategoryManager/SinkingFundManager/RecurringManager ficam — a spec limita aos dois casos.)

**Files:**
- Create: `components/ConfirmDialog.tsx`
- Modify: `components/InvoicePayButton.tsx`
- Modify: `components/AccountFormSheet.tsx:274-308` (`ArchiveButton`)
- Test: `test/ui/confirmDialog.test.tsx` (create)
- Test: `test/ui/invoicePayButton.test.tsx` (create)

**Interfaces:**
- Produces: `ConfirmDialog({ open, title, description?, confirmLabel, busy?, onConfirm, onCancel }: { open: boolean; title: string; description?: string; confirmLabel: string; busy?: boolean; onConfirm: () => void; onCancel: () => void })` — client component; renderiza `role="alertdialog"`, botão "Cancelar" fixo.

- [ ] **Step 1: Testes failing**

Criar `test/ui/confirmDialog.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ConfirmDialog } from "@/components/ConfirmDialog";

afterEach(() => cleanup());

describe("ConfirmDialog", () => {
  it("não renderiza fechado; confirma e cancela", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog open={false} title="Pagar fatura" confirmLabel="Pagar" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    rerender(
      <ConfirmDialog open title="Pagar fatura" description="Confirma?" confirmLabel="Pagar" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.getByRole("alertdialog", { name: "Pagar fatura" })).toBeInTheDocument();
    expect(screen.getByText("Confirma?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pagar" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
```

Criar `test/ui/invoicePayButton.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/cardInvoices", () => ({
  payCardInvoice: vi.fn(async () => ({ ok: true, data: { paidCents: 5000 } })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { InvoicePayButton } from "@/components/InvoicePayButton";
import { payCardInvoice } from "@/lib/actions/cardInvoices";

afterEach(() => cleanup());

const ASSETS = [{ id: "acc_1", name: "Corrente" }];

describe("InvoicePayButton", () => {
  it("usa ConfirmDialog próprio (não window.confirm) e paga ao confirmar", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    render(<InvoicePayButton invoiceId="inv_1" totalCents={5000} assetAccounts={ASSETS} />);

    fireEvent.click(screen.getByRole("button", { name: "Pagar fatura" }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Pagar fatura" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pagar" }));
    await waitFor(() => {
      expect(payCardInvoice).toHaveBeenCalledWith({ invoiceId: "inv_1", fromAccountId: "acc_1" });
    });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("cancelar fecha sem pagar", () => {
    render(<InvoicePayButton invoiceId="inv_1" totalCents={5000} assetAccounts={ASSETS} />);
    fireEvent.click(screen.getByRole("button", { name: "Pagar fatura" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(payCardInvoice).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
```

Run: `npm test -- test/ui/confirmDialog.test.tsx test/ui/invoicePayButton.test.tsx`
Expected: FAIL — `ConfirmDialog` não existe; InvoicePayButton ainda usa `window.confirm`.

- [ ] **Step 2: Criar `components/ConfirmDialog.tsx`**

```tsx
"use client";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, description, confirmLabel, busy, onConfirm, onCancel }: ConfirmDialogProps) {
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onCancel} aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-sm -translate-y-1/2 rounded-2xl bg-white p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        {description && <p className="mt-2 text-sm text-gray-600">{description}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-gray-300 py-2.5 text-sm font-medium text-gray-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "…" : confirmLabel}
          </button>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 3: Usar no `InvoicePayButton`**

Substituir o conteúdo de `components/InvoicePayButton.tsx` por:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { payCardInvoice } from "@/lib/actions/cardInvoices";
import { formatCents } from "@/lib/money";
import { ConfirmDialog } from "@/components/ConfirmDialog";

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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function requestPay() {
    if (!fromAccountId) { setError("Selecione a conta de origem."); return; }
    setError(null);
    setConfirmOpen(true);
  }

  async function pay() {
    setConfirmOpen(false);
    setBusy(true);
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
        onClick={requestPay}
        disabled={busy || assetAccounts.length === 0}
        className="rounded-lg bg-amber-600 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Pagando…" : "Pagar fatura"}
      </button>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
      <ConfirmDialog
        open={confirmOpen}
        title="Pagar fatura"
        description={`Pagar ${formatCents(totalCents)} desta fatura?`}
        confirmLabel="Pagar"
        onConfirm={pay}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
```

- [ ] **Step 4: Usar no `ArchiveButton`**

Em `components/AccountFormSheet.tsx`, adicionar `import { ConfirmDialog } from "@/components/ConfirmDialog";` no topo e substituir o componente `ArchiveButton` (linhas 274-308) por:

```tsx
export function ArchiveButton({ id, onRefresh, disabled }: ArchiveButtonProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleArchive() {
    setConfirmOpen(false);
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
        onClick={() => setConfirmOpen(true)}
        disabled={loading || disabled}
        className="text-xs text-gray-400 underline hover:text-gray-600 disabled:opacity-50"
      >
        {loading ? "Arquivando..." : "Arquivar"}
      </button>
      <ConfirmDialog
        open={confirmOpen}
        title="Arquivar conta"
        description="Ela ficará oculta da lista principal."
        confirmLabel="Arquivar"
        onConfirm={handleArchive}
        onCancel={() => setConfirmOpen(false)}
      />
    </span>
  );
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npm test -- test/ui/confirmDialog.test.tsx test/ui/invoicePayButton.test.tsx test/ui/accountFormSheet.test.tsx`
Expected: PASS.

- [ ] **Step 6: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 7: Commit**

```bash
git add components/ConfirmDialog.tsx components/InvoicePayButton.tsx components/AccountFormSheet.tsx test/ui/confirmDialog.test.tsx test/ui/invoicePayButton.test.tsx
git commit -m "feat(fase6): ConfirmDialog proprio no pagar fatura e arquivar conta (fim do confirm() nativo)"
```

---

### Task 6: QuickAdd — "+ nova" categoria sem `prompt()` + reset de parcelas

Dívidas 1 e 10. `components/QuickAddSheet.tsx:113-125` usa `prompt()`/`alert()`; o toggle "Despesa" (`:175`) não reseta `installments` (o "Receita" já reseta — deixar simétrico).

**Files:**
- Modify: `components/QuickAddSheet.tsx`
- Test: `test/ui/quickadd.test.tsx` (append)

**Interfaces:**
- Consumes: `createCategory` (action existente, payload `{ name, type }`).
- Produces: form inline com input `aria-label="Nome da nova categoria"` e botão "Criar"; erro de criação vai pro `errorMsg` existente (sem `alert`).

- [ ] **Step 1: Testes failing**

Append em `test/ui/quickadd.test.tsx` (dentro do `describe` existente; os mocks do topo do arquivo já cobrem `createCategory`):

```tsx
  it("'+ nova' abre form inline (sem prompt()) e cria categoria com o type ativo", async () => {
    const { createCategory } = await import("@/lib/actions/categories");
    const promptSpy = vi.spyOn(window, "prompt");

    render(<SheetWrapper />);
    await waitFor(() => expect(screen.getByText("Salvar")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+ nova" }));
    expect(promptSpy).not.toHaveBeenCalled();

    const input = screen.getByLabelText("Nome da nova categoria");
    fireEvent.change(input, { target: { value: "Pets" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => {
      expect(createCategory).toHaveBeenCalledWith({ name: "Pets", type: "EXPENSE" });
    });
    // form fecha após criar
    expect(screen.queryByLabelText("Nome da nova categoria")).not.toBeInTheDocument();
  });

  it("re-tap em Despesa reseta parcelas para 1", async () => {
    const { createTransaction } = await import("@/lib/actions/transactions");

    render(<SheetWrapper />);
    await waitFor(() => expect(screen.getByText("Salvar")).toBeInTheDocument());

    // valor 100,00
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getAllByRole("button", { name: "0" })[0]);

    fireEvent.click(screen.getByRole("button", { name: "Nubank" }));
    const parc = await screen.findByLabelText("Parcelas");
    fireEvent.change(parc, { target: { value: "3" } });

    fireEvent.click(screen.getByRole("button", { name: "Despesa" })); // re-tap deve zerar parcelas
    fireEvent.click(screen.getByRole("button", { name: "Alimentação" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "card_1", type: "EXPENSE", installments: 1 }),
      );
    });
  });
```

Run: `npm test -- test/ui/quickadd.test.tsx`
Expected: FAIL — não existe botão "Criar"/input (prompt ainda); `installments: 3` no segundo teste.

- [ ] **Step 2: Implementar em `components/QuickAddSheet.tsx`**

(a) Novos estados após `const [installments, setInstallments] = useState(1);`:

```tsx
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);
```

(b) No `useEffect` de prefill (após `setInstallments(1);`), adicionar:

```tsx
    setNewCatOpen(false);
    setNewCatName("");
```

(c) Substituir `handleNewCategory` (linhas 113-125) por:

```tsx
  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    setCreatingCat(true);
    const result = await createCategory({ name, type });
    setCreatingCat(false);
    if (!result.ok) {
      setErrorMsg(result.error.message);
      return;
    }
    const created = result.data as { id: string };
    setCategoryId(created.id);
    setNewCatOpen(false);
    setNewCatName("");
    setErrorMsg(null);
    router.refresh(); // aparece na lista no próximo open
  }
```

(d) Botão "+ nova": trocar `onClick={handleNewCategory}` por `onClick={() => setNewCatOpen(true)}`.

(e) Logo após o `</div>` que fecha a `div.flex.flex-wrap.gap-2` das chips de categoria, adicionar:

```tsx
            {newCatOpen && (
              <form onSubmit={handleCreateCategory} className="mt-2 flex items-center gap-2">
                <input
                  autoFocus
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Nome da nova categoria"
                  aria-label="Nome da nova categoria"
                  className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={!newCatName.trim() || creatingCat}
                  className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {creatingCat ? "…" : "Criar"}
                </button>
                <button
                  type="button"
                  onClick={() => { setNewCatOpen(false); setNewCatName(""); }}
                  className="px-1 py-2 text-sm text-zinc-500"
                >
                  Cancelar
                </button>
              </form>
            )}
```

(f) Toggle "Despesa" (linha ~175): trocar `onClick={() => { setType("EXPENSE"); setCategoryId(""); }}` por `onClick={() => { setType("EXPENSE"); setCategoryId(""); setInstallments(1); }}`.

- [ ] **Step 3: Rodar e ver passar**

Run: `npm test -- test/ui/quickadd.test.tsx` → PASS (4 testes).

- [ ] **Step 4: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 5: Commit**

```bash
git add components/QuickAddSheet.tsx test/ui/quickadd.test.tsx
git commit -m "feat(fase6): form inline de nova categoria no QuickAdd (fim do prompt) + reset de parcelas no toggle Despesa"
```

---

### Task 7: Feedback — erro do orçamento fora do `<ul>` + `aria-live` nos banners

Dívidas 11 e 12. Em `components/BudgetManager.tsx:35-36` o `<li role="alert">` de erro é filho da lista de orçamentos (semanticamente errado — erro não é item de orçamento) → mover pra fora como `<p role="alert">`. Banners de feedback sem `aria-live`/`role`: QuickAddSheet, AccountFormSheet (form + ArchiveButton), CategoryManager (3), InvoicePayButton.

**Files:**
- Modify: `components/BudgetManager.tsx:30-79`
- Modify: `components/QuickAddSheet.tsx` (errorMsg), `components/AccountFormSheet.tsx` (errorMsg + ArchiveButton error), `components/CategoryManager.tsx:190-192,374-378,468-470`, `components/InvoicePayButton.tsx` (error span)
- Test: `test/ui/budgetManager.test.tsx` (append)

**Interfaces:** nenhuma assinatura nova — só markup.

- [ ] **Step 1: Teste failing**

Append em `test/ui/budgetManager.test.tsx` (dentro do `describe`):

```tsx
  it("erro renderiza FORA do <ul> e com aria-live", async () => {
    const { setCategoryBudget } = await import("@/lib/actions/budgets");
    vi.mocked(setCategoryBudget).mockResolvedValueOnce({
      ok: false,
      error: { code: "ERROR", message: "Falha ao salvar" },
    });
    render(<BudgetManager rows={ROWS} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Falha ao salvar");
    expect(alert.closest("ul")).toBeNull();
    expect(alert).toHaveAttribute("aria-live", "assertive");
  });
```

Run: `npm test -- test/ui/budgetManager.test.tsx` → Expected: FAIL (`alert.closest("ul")` não é null).

- [ ] **Step 2: Implementar**

Em `components/BudgetManager.tsx`, trocar o `return` principal (a partir da linha 34) para envolver com `<div>` e tirar o erro da lista:

```tsx
  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" aria-live="assertive" className="text-xs text-red-600">{error}</p>
      )}
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          /* ...corpo do map INALTERADO... */
        })}
      </ul>
    </div>
  );
```

(Remover a linha antiga `{error && <li role="alert" ...>}`; o `map` interno não muda.)

Sweep de `aria-live` (adicionar atributos, sem mudar texto/classe):

| Arquivo/linha | De | Para |
|---|---|---|
| `QuickAddSheet.tsx` (`{errorMsg && <p className="mt-3 …">`) | `<p className=…>` | `<p role="alert" aria-live="assertive" className=…>` |
| `AccountFormSheet.tsx:145` (`{errorMsg && <div className="mb-4 …">`) | `<div className=…>` | `<div role="alert" aria-live="assertive" className=…>` |
| `AccountFormSheet.tsx` ArchiveButton (`{error && <span className="mr-2 …">`) | `<span className=…>` | `<span role="alert" aria-live="assertive" className=…>` |
| `CategoryManager.tsx:190-192` (CreateForm errorMsg) | `<div className=…>` | `<div role="alert" aria-live="assertive" className=…>` |
| `CategoryManager.tsx:374-378` (EditSheet errorMsg) | `<div className=…>` | `<div role="alert" aria-live="assertive" className=…>` |
| `CategoryManager.tsx:468-470` (actionError) | `<div className=…>` | `<div role="alert" aria-live="assertive" className=…>` |
| `InvoicePayButton.tsx` (`<span role="alert" …>`) | `role="alert"` | `role="alert" aria-live="assertive"` |

- [ ] **Step 3: Rodar e ver passar**

Run: `npm test -- test/ui/budgetManager.test.tsx` → PASS.

- [ ] **Step 4: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 5: Commit**

```bash
git add components/BudgetManager.tsx components/QuickAddSheet.tsx components/AccountFormSheet.tsx components/CategoryManager.tsx components/InvoicePayButton.tsx test/ui/budgetManager.test.tsx
git commit -m "fix(fase6): erro do orcamento fora do ul + aria-live nos banners de feedback"
```

---

### Task 8: Dashboard — drill-down do donut

Spec §4. Tap na fatia ou na linha do ranking navega para `/lancamentos?categoryId=<id>&status=ALL` (o extrato já parseia ambos — `app/(app)/lancamentos/page.tsx:26,29-36`). "Sem categoria" (`categoryId null`) não navega. Linhas do ranking ganham chevron + área de toque ≥ 44px (`min-h-11`).

**Files:**
- Modify: `components/CategoryDonut.tsx`
- Test: `test/ui/categoryDonut.test.tsx` (create)

**Interfaces:**
- Consumes: `Row { categoryId: string | null; name: string; color: string | null; totalCents: number }` (prop existente, inalterada); `useRouter().push`.

- [ ] **Step 1: Teste failing**

Criar `test/ui/categoryDonut.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import { CategoryDonut } from "@/components/CategoryDonut";

beforeEach(() => push.mockClear());
afterEach(() => cleanup());

const ROWS = [
  { categoryId: "cat_1", name: "Mercado", color: null, totalCents: 5000 },
  { categoryId: null, name: "Sem categoria", color: null, totalCents: 1000 },
];

describe("CategoryDonut — drill-down", () => {
  it("tap na linha do ranking navega pro extrato filtrado (status=ALL)", () => {
    render(<CategoryDonut rows={ROWS} />);
    fireEvent.click(screen.getByRole("button", { name: /Mercado/ }));
    expect(push).toHaveBeenCalledWith("/lancamentos?categoryId=cat_1&status=ALL");
  });

  it("'Sem categoria' não navega (extrato não tem esse filtro)", () => {
    render(<CategoryDonut rows={ROWS} />);
    const btn = screen.getByRole("button", { name: /Sem categoria/ });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(push).not.toHaveBeenCalled();
  });
});
```

Run: `npm test -- test/ui/categoryDonut.test.tsx` → Expected: FAIL (linhas são `<li>`, não botões).

- [ ] **Step 2: Implementar**

Substituir o conteúdo de `components/CategoryDonut.tsx` por:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCents } from "@/lib/money";

interface Row { categoryId: string | null; name: string; color: string | null; totalCents: number }

const FALLBACK = ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#10b981", "#ec4899", "#14b8a6", "#6366f1"];

function ChevronIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-gray-400" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

export function CategoryDonut({ rows }: { rows: Row[] }) {
  const router = useRouter();

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-4 text-center text-sm text-gray-500 shadow-sm">
        Sem gastos neste mês.
      </div>
    );
  }

  function drill(categoryId: string | null) {
    if (!categoryId) return; // "Sem categoria": o extrato não tem esse filtro (deferido pós-MVP)
    router.push(`/lancamentos?categoryId=${encodeURIComponent(categoryId)}&status=ALL`);
  }

  const data = rows.map((r, i) => ({
    name: r.name,
    value: r.totalCents,
    categoryId: r.categoryId,
    fill: r.color ?? FALLBACK[i % FALLBACK.length],
  }));

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Gastos por categoria</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={40}
              outerRadius={64}
              onClick={(_, index) => drill(data[index]?.categoryId ?? null)}
            >
              {data.map((d, i) => <Cell key={i} fill={d.fill} cursor={d.categoryId ? "pointer" : "default"} />)}
            </Pie>
            <Tooltip formatter={(v) => formatCents(Number(v))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-1">
        {rows.slice(0, 5).map((r, i) => (
          <li key={r.categoryId ?? `none-${i}`}>
            <button
              type="button"
              onClick={() => drill(r.categoryId)}
              disabled={!r.categoryId}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-xs"
            >
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color ?? FALLBACK[i % FALLBACK.length] }} />
                {r.name}
              </span>
              <span className="flex items-center gap-1">
                <span className="tabular-nums text-gray-600">{formatCents(r.totalCents)}</span>
                {r.categoryId && <ChevronIcon />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 3: Rodar e ver passar**

Run: `npm test -- test/ui/categoryDonut.test.tsx` → PASS.

- [ ] **Step 4: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 5: Commit**

```bash
git add components/CategoryDonut.tsx test/ui/categoryDonut.test.tsx
git commit -m "feat(fase6): drill-down do donut para o extrato filtrado (fatia e ranking; 'Sem categoria' nao navega)"
```

---

### Task 9: Dark mode (1/2) — tokens semânticos + sweep mecânico + Recharts

Spec §2 (estilização). Definir tokens em `globals.css` (`:root` light, `.dark` overrides, `@theme inline` p/ utilitários) e fazer o **sweep mecânico único** das cores neutras nos componentes/páginas. Cores semânticas de domínio (verde receita, vermelho despesa, azul ação, âmbar pendência, cores de categoria/espaço, `bg-black/40`, banners `bg-red-50`/`bg-amber-50`) **ficam literais**. Recharts recebe CSS vars pra tooltip/eixos.

Nesta task o app continua sempre light (ninguém seta `.dark` ainda) — o toggle vem na Task 10. Sem testes novos (mudança de estilo puro); o gate são a suite existente (queries por role/label, não por classe), `tsc`, `build` e o grep de sobras.

**Files:**
- Modify: `app/globals.css`
- Modify (sweep): todos os `components/*.tsx` com classes neutras e as páginas `app/(app)/**/*.tsx`, `app/(auth)/login/page.tsx`, `app/onboarding/page.tsx`, `app/(app)/layout.tsx`
- Modify (Recharts): `components/ProjectionChart.tsx`, `components/CategoryOverTimeCard.tsx`, `components/CategoryDonut.tsx`

**Interfaces:**
- Produces: utilitários Tailwind `bg-background`, `bg-card`, `bg-muted`, `border-border`, `divide-border`, `text-foreground`, `text-muted-foreground`, `text-background` — **todas as tasks seguintes usam esses nomes**.

- [ ] **Step 1: Reescrever `app/globals.css`**

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

:root {
  --background: #ffffff;
  --card: #ffffff;
  --border: #e5e7eb;
  --foreground: #171717;
  --muted: #f4f4f5;
  --muted-foreground: #6b7280;
}

.dark {
  --background: #0a0a0a;
  --card: #171717;
  --border: #27272a;
  --foreground: #ededed;
  --muted: #27272a;
  --muted-foreground: #a1a1aa;
}

@theme inline {
  --color-background: var(--background);
  --color-card: var(--card);
  --color-border: var(--border);
  --color-foreground: var(--foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}

body {
  background: var(--background);
  color: var(--foreground);
  font-family: Arial, Helvetica, sans-serif;
}
```

(O bloco `@media (prefers-color-scheme: dark)` antigo SAI — o modo system passa a ser resolvido pelo script inline da Task 10 aplicando `.dark`.)

- [ ] **Step 2: Sweep mecânico — tabela exata de→para**

Aplicar em `components/*.tsx` (todos) e nas páginas `app/(app)/**/*.tsx` (inclui `layout.tsx`), `app/(auth)/login/page.tsx`, `app/onboarding/page.tsx`, `app/page.tsx`, `app/invite/**/*.tsx` (se tiver classes). Substituição textual de classe inteira (cuidado com prefixos `hover:` — tratar cada célula da tabela também com o prefixo):

| De | Para |
|---|---|
| `bg-white` | `bg-card` |
| `bg-gray-50`, `bg-zinc-50` | `bg-muted` |
| `bg-gray-100`, `bg-zinc-100` | `bg-muted` |
| `bg-zinc-200` (e `hover:bg-zinc-200`) | `bg-muted` / `hover:bg-muted` |
| `hover:bg-gray-100` | `hover:bg-muted` |
| `bg-zinc-300` (handle do sheet) | `bg-border` |
| `bg-zinc-800`, `bg-zinc-900` (chips selecionadas / botões pretos) | `bg-foreground` e trocar o `text-white` DESSE elemento por `text-background` |
| `border-gray-100`, `border-gray-200`, `border-gray-300`, `border-zinc-200`, `border-zinc-300` | `border-border` |
| `divide-gray-100` | `divide-border` |
| `text-gray-900`, `text-gray-800`, `text-gray-700`, `text-zinc-900`, `text-zinc-700` | `text-foreground` |
| `text-gray-600`, `text-gray-500`, `text-gray-400`, `text-zinc-600`, `text-zinc-500`, `text-zinc-400` | `text-muted-foreground` |
| `hover:text-gray-700`, `hover:text-gray-600`, `hover:text-gray-800`, `hover:text-zinc-600` | `hover:text-foreground` |

**NÃO mexer:** `text-white` em botões coloridos (blue/red/amber/emerald), `bg-blue-*`, `bg-red-*`, `bg-amber-*`, `bg-emerald-*`, `text-red-*`, `text-amber-*`, `text-emerald-*`, `text-blue-*`, `bg-red-50`, `bg-amber-50`, `bg-amber-100`, `bg-emerald-100`, `border-amber-300`, `divide-gray-100`→só a listada, `bg-black/40`, `focus:border-blue-500`, `focus:ring-blue-500`, cores hex inline (categoria/espaço/gráficos).

- [ ] **Step 3: Verificar sobras com grep**

Run (Git Bash):
```bash
grep -rnE "bg-white|bg-gray-[0-9]+|bg-zinc-[0-9]+|text-gray-[0-9]+|text-zinc-[0-9]+|border-gray-[0-9]+|border-zinc-[0-9]+|divide-gray-[0-9]+" components app --include="*.tsx"
```
Expected: **nenhum match**. (Se sobrar algo intencional, justificar no commit.)

- [ ] **Step 4: Recharts via CSS vars**

`components/CategoryDonut.tsx` — no `<Tooltip>`:

```tsx
<Tooltip
  formatter={(v) => formatCents(Number(v))}
  contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "0.5rem", color: "var(--foreground)" }}
  itemStyle={{ color: "var(--foreground)" }}
/>
```

`components/ProjectionChart.tsx` — eixos e tooltip:

```tsx
<XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} interval={1} stroke="var(--border)" />
<YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={48} stroke="var(--border)" />
<Tooltip
  formatter={(v) => `R$ ${Number(v).toFixed(2)}`}
  contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "0.5rem", color: "var(--foreground)" }}
  itemStyle={{ color: "var(--foreground)" }}
/>
```

`components/CategoryOverTimeCard.tsx` — idem:

```tsx
<XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" />
<YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" />
<Tooltip
  formatter={(value) => `R$ ${Number(value).toFixed(2)}`}
  contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "0.5rem", color: "var(--foreground)" }}
  itemStyle={{ color: "var(--foreground)" }}
/>
```

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas (testes selecionam por role/label — se algum quebrar por classe, ajustar o teste é aceitável SÓ se ele assertava classe neutra). `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 6: Checagem visual rápida (dev)**

Run: `npm run dev` → abrir http://localhost:3000/dashboard e conferir que o app está IGUAL ao de antes (tokens light = valores antigos). No DevTools, adicionar manualmente `class="dark"` no `<html>` e conferir cards/textos/bordas legíveis. Remover depois.

- [ ] **Step 7: Commit**

```bash
git add app/globals.css components app
git commit -m "feat(fase6): tokens semanticos de tema (CSS vars + @theme inline) + sweep mecanico e recharts com var()"
```

---

### Task 10: Dark mode (2/2) — cookie `theme` + script inline + `ThemeToggle` + `theme-color`

Spec §2 (estado). Cookie `theme` ∈ `light|dark|system` (ausente = system). Server renderiza `<html class="dark">` quando cookie=dark; script inline mínimo no `<head>` resolve o modo system **antes do 1º paint** e segue mudanças do SO; `<meta name="theme-color">` acompanha. Toggle client grava cookie via `document.cookie` (SEM server action — preferência de dispositivo).

**Files:**
- Modify: `app/layout.tsx`
- Create: `components/ThemeToggle.tsx`
- Test: `test/ui/themeToggle.test.tsx` (create)

**Interfaces:**
- Produces: `ThemeToggle()` (client, sem props) — radiogroup "Tema" com opções Claro/Escuro/Sistema; usada pela tela Perfil (Task 13). Cookie: `theme=<light|dark|system>; path=/; max-age=31536000; SameSite=Lax`. Cores do `theme-color`: light `#ffffff`, dark `#0a0a0a`.

- [ ] **Step 1: Teste failing**

Criar `test/ui/themeToggle.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ThemeToggle } from "@/components/ThemeToggle";

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
}

beforeEach(() => {
  document.cookie = "theme=; path=/; max-age=0";
  document.documentElement.classList.remove("dark");
  stubMatchMedia(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ThemeToggle", () => {
  it("Escuro: grava cookie e aplica .dark no <html>", () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(document.cookie).toContain("theme=dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(screen.getByRole("radio", { name: "Escuro" })).toHaveAttribute("aria-checked", "true");
  });

  it("Claro: grava cookie e remove .dark", () => {
    document.documentElement.classList.add("dark");
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Claro" }));
    expect(document.cookie).toContain("theme=light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("Sistema: grava cookie e segue prefers-color-scheme (SO escuro → .dark)", () => {
    stubMatchMedia(true);
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Sistema" }));
    expect(document.cookie).toContain("theme=system");
    expect(document.documentElement).toHaveClass("dark");
  });
});
```

Run: `npm test -- test/ui/themeToggle.test.tsx` → Expected: FAIL (componente não existe).

- [ ] **Step 2: Criar `components/ThemeToggle.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";

const OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
  { value: "system", label: "Sistema" },
];

const THEME_COLOR = { light: "#ffffff", dark: "#0a0a0a" };

function readTheme(): Theme {
  const m = document.cookie.match(/(?:^|; )theme=(light|dark|system)/);
  return (m?.[1] as Theme | undefined) ?? "system";
}

function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", dark ? THEME_COLOR.dark : THEME_COLOR.light);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");

  // cookie só existe no client — hidrata o estado depois do mount
  useEffect(() => {
    setTheme(readTheme());
  }, []);

  function select(t: Theme) {
    setTheme(t);
    document.cookie = `theme=${t}; path=/; max-age=31536000; SameSite=Lax`;
    applyTheme(t);
  }

  return (
    <div role="radiogroup" aria-label="Tema" className="flex gap-1 rounded-xl border border-border p-1">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          onClick={() => select(o.value)}
          className={`flex-1 rounded-lg py-2 text-sm font-medium ${
            theme === o.value ? "bg-foreground text-background" : "text-muted-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
```

(Mudança de SO com o app aberto em modo system: o listener é do script inline do layout — registrado a cada load. Após trocar pra "Sistema" pelo toggle, a preferência corrente é aplicada na hora; o listener passa a valer no próximo load. Aceitável e documentado aqui.)

- [ ] **Step 3: Rodar e ver passar**

Run: `npm test -- test/ui/themeToggle.test.tsx` → PASS (3 testes).

- [ ] **Step 4: Root layout — cookie + script inline + theme-color**

Substituir `app/layout.tsx` por:

```tsx
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "App Finanças",
  description: "Finanças pessoais por espaços isolados.",
  manifest: "/manifest.webmanifest",
};
export const viewport: Viewport = {
  themeColor: "#ffffff", // o script inline/toggle atualizam pro tema efetivo antes do paint
  width: "device-width",
  initialScale: 1,
};

// Roda ANTES do 1º paint: resolve o modo system (cookie ausente/=system) e sincroniza
// o theme-color. Cookie light/dark explícito: classe já veio do server, só ajusta o meta.
const themeInitScript = `(function(){try{
var m=document.cookie.match(/(?:^|; )theme=(light|dark)/);
function setMeta(d){var el=document.querySelector('meta[name="theme-color"]');if(!el){el=document.createElement("meta");el.setAttribute("name","theme-color");document.head.appendChild(el);}el.setAttribute("content",d?"#0a0a0a":"#ffffff");}
if(m){setMeta(m[1]==="dark");return;}
var mq=window.matchMedia("(prefers-color-scheme: dark)");
var apply=function(){document.documentElement.classList.toggle("dark",mq.matches);setMeta(mq.matches);};
apply();
mq.addEventListener("change",apply);
}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html lang="pt-BR" className={theme === "dark" ? "dark" : undefined}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
```

- [ ] **Step 5: Gate completo + checagem manual**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.
Manual (dev): setar cookie `theme=dark` no DevTools → reload → página nasce escura sem flash.

- [ ] **Step 6: Commit**

```bash
git add app/layout.tsx components/ThemeToggle.tsx test/ui/themeToggle.test.tsx
git commit -m "feat(fase6): dark mode com cookie theme, script inline anti-flash (modo system) e ThemeToggle 3 estados"
```

---

### Task 11: Polish iOS — safe-areas, `appleWebApp`, apple-touch-icon e miudezas nativas

Spec §3 (primeira metade). `viewport-fit=cover`; BottomNav e header respeitam safe-areas; metadata `appleWebApp` + ícone 180×180 (senão o iOS usa screenshot da página como ícone); tap-highlight/overscroll/user-select.

**Files:**
- Modify: `app/layout.tsx` (viewport + metadata)
- Create: `app/apple-icon.png` (gerado do `public/icons/icon-512.png`)
- Modify: `components/BottomNav.tsx:93` (nav) e `app/(app)/layout.tsx:35-44` (header/main)
- Modify: `app/globals.css` (miudezas)

**Interfaces:** nenhuma — só markup/assets. (Next serve `app/apple-icon.png` automaticamente como `<link rel="apple-touch-icon">`.)

- [ ] **Step 1: Viewport + appleWebApp em `app/layout.tsx`**

```tsx
export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
```

E no `metadata`:

```tsx
export const metadata: Metadata = {
  title: "App Finanças",
  description: "Finanças pessoais por espaços isolados.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Finanças",
  },
};
```

- [ ] **Step 2: Gerar `app/apple-icon.png` (180×180) a partir do 512**

Run (PowerShell):

```powershell
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile("C:\Jean\app_financas\public\icons\icon-512.png")
$bmp = New-Object System.Drawing.Bitmap 180, 180
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($src, 0, 0, 180, 180)
$bmp.Save("C:\Jean\app_financas\app\apple-icon.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose(); $src.Dispose()
```

Verify: `Test-Path C:\Jean\app_financas\app\apple-icon.png` → True.

- [ ] **Step 3: Safe-areas**

`components/BottomNav.tsx` linha 93 — trocar:

```tsx
<nav className="fixed bottom-0 left-0 right-0 z-50 flex h-16 items-stretch border-t border-border bg-card shadow-sm">
```

por:

```tsx
<nav className="fixed bottom-0 left-0 right-0 z-50 flex h-[calc(4rem+env(safe-area-inset-bottom))] select-none items-stretch border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-sm">
```

`app/(app)/layout.tsx` — header ganha safe-area-top e o main compensa a nav maior:

```tsx
<header className="flex select-none items-center gap-2 border-b border-border p-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
```

```tsx
<main className="flex-1 p-4 pb-[calc(5rem+env(safe-area-inset-bottom))]">{children}</main>
```

(As classes `border-b`/`border-border` conforme o sweep da Task 9.)

- [ ] **Step 4: Miudezas em `app/globals.css`** (append no fim)

```css
/* sensação nativa no app instalado */
html {
  -webkit-tap-highlight-color: transparent;
}

body {
  overscroll-behavior-y: none; /* mata pull-to-refresh acidental no PWA */
}
```

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso (conferir no output que a rota `/apple-icon.png` aparece).

- [ ] **Step 6: Commit**

```bash
git add app/layout.tsx app/apple-icon.png components/BottomNav.tsx app/"(app)"/layout.tsx app/globals.css
git commit -m "feat(fase6): safe-areas + meta iOS (appleWebApp, apple-touch-icon 180) + miudezas nativas"
```

---

### Task 12: `WorkspaceSwitcher` estilo Slack/Notion

Spec §3. Substitui o `<select>`+"trocar" do header (`app/(app)/layout.tsx:37-42`). Avatar quadrado arredondado com inicial + cor por `kind` (PERSONAL azul, BUSINESS âmbar, OTHER cinza), popover com check no ativo, mesma action `switchWorkspace`, entrada "Gerenciar espaços" → `/mais/espacos`, fecha em tap-fora/Esc.

**Files:**
- Create: `components/WorkspaceSwitcher.tsx`
- Modify: `app/(app)/layout.tsx`
- Test: `test/ui/workspaceSwitcher.test.tsx` (create)

**Interfaces:**
- Consumes: `switchWorkspace(workspaceId: string)` de `lib/actions/workspaces` (redireciona — por isso NÃO passa pelo `callAction` da Task 16); `listWorkspaces()` já retorna `{ id, name, kind, role }`.
- Produces: `WorkspaceSwitcher({ spaces, activeId }: { spaces: { id: string; name: string; kind: WorkspaceKind }[]; activeId: string })` (client). `WorkspaceKind` é o enum do Prisma (`PERSONAL | BUSINESS | OTHER`).

- [ ] **Step 1: Teste failing**

Criar `test/ui/workspaceSwitcher.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/workspaces", () => ({
  switchWorkspace: vi.fn(async () => {}),
}));

import { WorkspaceSwitcher } from "@/components/WorkspaceSwitcher";
import { switchWorkspace } from "@/lib/actions/workspaces";

afterEach(() => cleanup());

const SPACES = [
  { id: "ws_a", name: "Pessoal", kind: "PERSONAL" as const },
  { id: "ws_b", name: "Loja", kind: "BUSINESS" as const },
];

describe("WorkspaceSwitcher", () => {
  it("abre o popover, marca o ativo e troca de espaço pela MESMA action", async () => {
    render(<WorkspaceSwitcher spaces={SPACES} activeId="ws_a" />);

    fireEvent.click(screen.getByRole("button", { name: /Pessoal/ }));
    const options = screen.getAllByRole("button", { name: /Pessoal|Loja/ });
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText("ativo")).toBeInTheDocument(); // check no ativo

    fireEvent.click(screen.getByRole("button", { name: /Loja/ }));
    expect(switchWorkspace).toHaveBeenCalledWith("ws_b");
  });

  it("tem entrada 'Gerenciar espaços' apontando pra /mais/espacos e fecha no Esc", () => {
    render(<WorkspaceSwitcher spaces={SPACES} activeId="ws_a" />);
    fireEvent.click(screen.getByRole("button", { name: /Pessoal/ }));

    const manage = screen.getByRole("link", { name: "Gerenciar espaços" });
    expect(manage).toHaveAttribute("href", "/mais/espacos");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("link", { name: "Gerenciar espaços" })).not.toBeInTheDocument();
  });
});
```

Run: `npm test -- test/ui/workspaceSwitcher.test.tsx` → Expected: FAIL (componente não existe).

- [ ] **Step 2: Criar `components/WorkspaceSwitcher.tsx`**

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { WorkspaceKind } from "@prisma/client";
import { switchWorkspace } from "@/lib/actions/workspaces";

export interface SpaceOption {
  id: string;
  name: string;
  kind: WorkspaceKind;
}

// mesmas cores de kind da tela Espaços/onboarding: pessoal azul, negócio âmbar
const KIND_BG: Record<WorkspaceKind, string> = {
  PERSONAL: "bg-blue-600",
  BUSINESS: "bg-amber-600",
  OTHER: "bg-zinc-600",
};

function ChevronDown() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-muted-foreground" aria-hidden="true">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

export function WorkspaceSwitcher({ spaces, activeId }: { spaces: SpaceOption[]; activeId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const active = spaces.find((s) => s.id === activeId) ?? spaces[0];

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!active) return null;

  async function handleSwitch(id: string) {
    if (id === activeId) {
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      await switchWorkspace(id); // server action existente; redireciona pro /dashboard
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-muted"
      >
        <span aria-hidden="true" className={`flex h-7 w-7 items-center justify-center rounded-lg text-sm font-bold text-white ${KIND_BG[active.kind]}`}>
          {active.name.charAt(0).toUpperCase()}
        </span>
        <span className="max-w-40 truncate text-sm font-semibold text-foreground">{active.name}</span>
        <ChevronDown />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-xl border border-border bg-card p-1 shadow-lg">
          {spaces.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSwitch(s.id)}
              disabled={busy}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
            >
              <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold text-white ${KIND_BG[s.kind]}`}>
                {s.name.charAt(0).toUpperCase()}
              </span>
              <span className="flex-1 truncate text-foreground">{s.name}</span>
              {s.id === activeId && <span aria-label="ativo">✓</span>}
            </button>
          ))}
          <div className="my-1 border-t border-border" />
          <Link
            href="/mais/espacos"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-2 py-2 text-sm text-muted-foreground hover:bg-muted"
          >
            Gerenciar espaços
          </Link>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Trocar no header do `app/(app)/layout.tsx`**

Remover o import de `switchWorkspace` (fica só `listWorkspaces`) e o `<form>` inteiro do header (linhas 37-42); adicionar `import { WorkspaceSwitcher } from "@/components/WorkspaceSwitcher";`. Header vira:

```tsx
<header className="flex select-none items-center gap-2 border-b border-border p-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
  <WorkspaceSwitcher spaces={spaces} activeId={ctx.workspaceId} />
</header>
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/ui/workspaceSwitcher.test.tsx` → PASS.

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 6: Commit**

```bash
git add components/WorkspaceSwitcher.tsx app/"(app)"/layout.tsx test/ui/workspaceSwitcher.test.tsx
git commit -m "feat(fase6): WorkspaceSwitcher estilo Slack no header (avatar por kind, check no ativo, gerenciar espacos)"
```

---

### Task 13: Tela Perfil + Sair (limpa caches do SW)

Spec §3. `/mais/perfil`: avatar+nome+e-mail da sessão Google (via `auth()`, sem query nova), `ThemeToggle` (Task 10), botão **Sair** (limpa caches do SW e chama `signOut` — primeiro logout do app), versão do `package.json` no rodapé. NÃO entra: edição de nome/foto, exclusão de conta, notificações.

**Files:**
- Create: `lib/actions/logout.ts`
- Create: `lib/client/clearSwCaches.ts`
- Create: `components/LogoutButton.tsx`
- Create: `app/(app)/mais/perfil/page.tsx`
- Test: `test/ui/logoutButton.test.tsx` (create)

**Interfaces:**
- Consumes: `signOut` de `lib/auth.ts` (exportado, nunca usado na UI até aqui); `ThemeToggle` da Task 10.
- Produces: `logout(): Promise<void>` (server action, redireciona pra `/login`); `clearSwCaches(): Promise<void>` (client util, no-op sem `caches`); `LogoutButton()` (client, sem props).

- [ ] **Step 1: Testes failing**

Criar `test/ui/logoutButton.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/logout", () => ({ logout: vi.fn(async () => {}) }));

import { LogoutButton } from "@/components/LogoutButton";
import { logout } from "@/lib/actions/logout";
import { clearSwCaches } from "@/lib/client/clearSwCaches";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LogoutButton / clearSwCaches", () => {
  it("clearSwCaches deleta todos os caches (e é no-op sem a API)", async () => {
    await expect(clearSwCaches()).resolves.toBeUndefined(); // jsdom não tem caches → no-op

    const del = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: vi.fn(async () => ["a", "b"]), delete: del });
    await clearSwCaches();
    expect(del).toHaveBeenCalledWith("a");
    expect(del).toHaveBeenCalledWith("b");
  });

  it("Sair limpa os caches ANTES do signOut", async () => {
    const del = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: vi.fn(async () => ["runtime"]), delete: del });

    render(<LogoutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(del).toHaveBeenCalledTimes(1);
    expect(del.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(logout).mock.invocationCallOrder[0]);
  });
});
```

Run: `npm test -- test/ui/logoutButton.test.tsx` → Expected: FAIL (módulos não existem).

- [ ] **Step 2: Implementar os três módulos**

`lib/actions/logout.ts`:

```ts
"use server";
import { signOut } from "../auth";

export async function logout() {
  await signOut({ redirectTo: "/login" });
}
```

`lib/client/clearSwCaches.ts`:

```ts
/** Limpa TODOS os caches do SW (runtime + precache). Logout em dispositivo
 *  compartilhado não pode servir telas financeiras da sessão encerrada. */
export async function clearSwCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
}
```

`components/LogoutButton.tsx`:

```tsx
"use client";

import { useState } from "react";
import { clearSwCaches } from "@/lib/client/clearSwCaches";
import { logout } from "@/lib/actions/logout";

export function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      await clearSwCaches(); // antes do signOut: sem telas financeiras offline pós-logout
      await logout();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={busy}
      className="w-full rounded-xl border border-border bg-card py-3 text-sm font-semibold text-red-600 disabled:opacity-50"
    >
      {busy ? "Saindo…" : "Sair"}
    </button>
  );
}
```

- [ ] **Step 3: Rodar e ver passar**

Run: `npm test -- test/ui/logoutButton.test.tsx` → PASS.

- [ ] **Step 4: Criar `app/(app)/mais/perfil/page.tsx`**

```tsx
import { auth } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LogoutButton } from "@/components/LogoutButton";
import pkg from "@/package.json";

export default async function PerfilPage() {
  const session = await auth();
  const user = session?.user;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-foreground">Perfil</h1>

      <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        {user?.image ? (
          // avatar do Google (domínio externo, 56px) — next/image não paga o custo aqui
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full" />
        ) : (
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-xl font-bold text-muted-foreground">
            {(user?.name ?? user?.email ?? "?").charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-foreground">{user?.name ?? "—"}</p>
          <p className="truncate text-sm text-muted-foreground">{user?.email ?? ""}</p>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Tema</h2>
        <ThemeToggle />
      </section>

      <LogoutButton />

      <p className="text-center text-xs text-muted-foreground">App Finanças v{pkg.version}</p>
    </div>
  );
}
```

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso (rota `/mais/perfil` no output).

- [ ] **Step 6: Commit**

```bash
git add lib/actions/logout.ts lib/client/clearSwCaches.ts components/LogoutButton.tsx app/"(app)"/mais/perfil/page.tsx test/ui/logoutButton.test.tsx
git commit -m "feat(fase6): tela Perfil (sessao Google, toggle de tema, versao) + Sair limpando caches do SW"
```

---

### Task 14: Hub "Mais" + BottomNav

Spec §3. `/mais` vira hub de navegação com 6 entradas (Espaços, Categorias, Orçamento, Recorrências, Caixinhas, Perfil), cada uma com ícone + label + chevron e toque ≥ 44px. `BottomNav` passa a apontar "Mais" → `/mais` (o `isActive` por `startsWith` já cobre as subrotas).

**Files:**
- Create: `app/(app)/mais/page.tsx`
- Modify: `components/BottomNav.tsx:18-21,62-67`
- Test: `test/ui/maisHub.test.tsx` (create)

**Interfaces:**
- Consumes: rotas existentes `/mais/espacos`, `/mais/categorias`, `/mais/orcamento`, `/mais/recorrencias`, `/mais/caixinhas` e `/mais/perfil` (Task 13).

- [ ] **Step 1: Teste failing**

Criar `test/ui/maisHub.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import MaisPage from "@/app/(app)/mais/page";

afterEach(() => cleanup());

const EXPECTED: Array<[string, string]> = [
  ["Espaços", "/mais/espacos"],
  ["Categorias", "/mais/categorias"],
  ["Orçamento", "/mais/orcamento"],
  ["Recorrências", "/mais/recorrencias"],
  ["Caixinhas", "/mais/caixinhas"],
  ["Perfil", "/mais/perfil"],
];

describe("Hub Mais", () => {
  it("renderiza as 6 entradas com os hrefs certos", () => {
    render(<MaisPage />);
    for (const [label, href] of EXPECTED) {
      expect(screen.getByRole("link", { name: new RegExp(label) })).toHaveAttribute("href", href);
    }
  });
});
```

Run: `npm test -- test/ui/maisHub.test.tsx` → Expected: FAIL (`/mais/page.tsx` não existe).

- [ ] **Step 2: Criar `app/(app)/mais/page.tsx`** (componente síncrono, sem data — renderizável no jsdom)

```tsx
import Link from "next/link";

const ENTRIES = [
  { href: "/mais/espacos", label: "Espaços", icon: "🏢" },
  { href: "/mais/categorias", label: "Categorias", icon: "🏷️" },
  { href: "/mais/orcamento", label: "Orçamento", icon: "🎯" },
  { href: "/mais/recorrencias", label: "Recorrências", icon: "🔁" },
  { href: "/mais/caixinhas", label: "Caixinhas", icon: "🐷" },
  { href: "/mais/perfil", label: "Perfil", icon: "👤" },
];

export default function MaisPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-foreground">Mais</h1>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {ENTRIES.map((e) => (
          <li key={e.href}>
            <Link href={e.href} className="flex min-h-11 items-center gap-3 px-4 py-3">
              <span aria-hidden="true" className="text-lg">{e.icon}</span>
              <span className="flex-1 text-sm font-medium text-foreground">{e.label}</span>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-muted-foreground" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 3: Apontar o BottomNav pro hub**

Em `components/BottomNav.tsx`: na constante `NAV_ITEMS_RIGHT` trocar `{ label: "Mais", href: "/mais/espacos" }` por `{ label: "Mais", href: "/mais" }`; no `ICON_MAP` trocar a chave `"/mais/espacos"` por `"/mais"`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/ui/maisHub.test.tsx` → PASS.

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 6: Commit**

```bash
git add app/"(app)"/mais/page.tsx components/BottomNav.tsx test/ui/maisHub.test.tsx
git commit -m "feat(fase6): hub Mais com 6 entradas + BottomNav aponta para /mais"
```

---

### Task 15: PWA — Serwist (SW, precache, /~offline, provider)

Spec §1. `@serwist/next` v9: config no `next.config.ts`, worker em `app/sw.ts` (o `defaultCache` de `@serwist/next/worker` JÁ implementa network-first p/ páginas/RSC com cópia em cache e cache-first p/ estáticos), fallback de navegação sem cache → `/~offline`, registro via `SerwistProvider`, desabilitado em dev. `public/sw.js` é artefato de build → `.gitignore`.

**Files:**
- Modify: `package.json` (deps novas, exatas)
- Modify: `next.config.ts`
- Create: `app/sw.ts`
- Create: `app/~offline/page.tsx`, `app/~offline/retry-button.tsx`
- Modify: `app/layout.tsx` (SerwistProvider)
- Modify: `tsconfig.json` (lib webworker)
- Modify: `.gitignore`

**Interfaces:**
- Produces: SW registrado em produção (`/sw.js`); página estática `/~offline`. Sem teste unitário de SW (runtime de browser; Serwist é lib madura) — cobertura indireta: `npm run build` compila `app/sw.ts` e gera `public/sw.js` (erro de config quebra o gate); comportamento offline no smoke manual (Task 17).

- [ ] **Step 1: Instalar (pinado exato)**

Run: `npm install --save-exact serwist@9.5.11 @serwist/next@9.5.11`
Verify: `package.json` mostra `"serwist": "9.5.11"` e `"@serwist/next": "9.5.11"` (sem `^`).

- [ ] **Step 2: `next.config.ts`**

```ts
import type { NextConfig } from "next";
import { randomUUID } from "node:crypto";
import withSerwistInit from "@serwist/next";

// revision única por build p/ versionar o precache do /~offline.
// randomUUID e não `git rev-parse`: o build precisa funcionar fora de checkout git.
const revision = randomUUID();

const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  additionalPrecacheEntries: [{ url: "/~offline", revision }],
  disable: process.env.NODE_ENV === "development", // SW em dev envenena cache e atrapalha hot reload
});

const nextConfig: NextConfig = {};

export default withSerwist(nextConfig);
```

- [ ] **Step 3: `tsconfig.json`** — na `compilerOptions.lib`, trocar:

```json
    "lib": ["dom", "dom.iterable", "esnext"],
```

por:

```json
    "lib": ["dom", "dom.iterable", "esnext", "webworker"],
```

- [ ] **Step 4: `app/sw.ts`** (template oficial Serwist v9)

```ts
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";

// `injectionPoint` do manifest de precache (default: self.__SW_MANIFEST)
declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache, // páginas/RSC network-first com cópia em cache; estáticos cache-first
  fallbacks: {
    entries: [
      {
        url: "/~offline", // só quando a navegação falha E não há cópia em cache da tela pedida
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();
```

- [ ] **Step 5: Página `/~offline`**

`app/~offline/retry-button.tsx`:

```tsx
"use client";

export function RetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white"
    >
      Tentar de novo
    </button>
  );
}
```

`app/~offline/page.tsx`:

```tsx
import type { Metadata } from "next";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "Sem conexão" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-4xl" aria-hidden="true">📡</p>
      <h1 className="text-xl font-semibold text-foreground">Você está sem conexão</h1>
      <p className="text-sm text-muted-foreground">Esta tela ainda não tem cópia salva neste dispositivo.</p>
      <RetryButton />
    </main>
  );
}
```

- [ ] **Step 6: Registrar no root layout**

Em `app/layout.tsx`, adicionar `import { SerwistProvider } from "@serwist/next/react";` e envolver o conteúdo do body:

```tsx
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <SerwistProvider swUrl="/sw.js" disable={process.env.NODE_ENV === "development"}>
          {children}
        </SerwistProvider>
      </body>
```

- [ ] **Step 7: `.gitignore`** (append)

```
# serwist (gerado no build)
/public/sw.js
/public/sw.js.map
/public/swe-worker-*.js
```

- [ ] **Step 8: Gate completo + verificação do artefato**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.
Verify (PowerShell): `Test-Path public/sw.js` → **True**; `git status --porcelain` → não lista `public/sw.js`.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json next.config.ts tsconfig.json app/sw.ts app/~offline .gitignore app/layout.tsx
git commit -m "feat(fase6): PWA com Serwist (network-first via defaultCache, precache + fallback /~offline, SW so em prod)"
```

---

### Task 16: Offline UX — `OfflineBanner` + chokepoint `callAction`

Spec §1 (últimos itens). Banner discreto ouvindo `online`/`offline` via `useSyncExternalStore` (sem network-probing). Escritas offline: server action falha com fetch error → helper único `callAction` converte em `ActionResult` legível `"Sem conexão. Tente novamente."` — sweep mecânico dos call sites (que já renderizam `res.error.message`).

**Files:**
- Create: `components/OfflineBanner.tsx`
- Create: `lib/client/callAction.ts`
- Modify: `app/(app)/layout.tsx` (banner)
- Modify (sweep): `components/QuickAddSheet.tsx`, `components/AccountFormSheet.tsx`, `components/CategoryManager.tsx`, `components/BudgetManager.tsx`, `components/SinkingFundManager.tsx`, `components/RecurringManager.tsx`, `components/InvoicePayButton.tsx`, `components/ConfirmBanner.tsx`
- Test: `test/ui/offlineBanner.test.tsx`, `test/ui/callAction.test.ts` (create)

**Interfaces:**
- Produces: `OfflineBanner()` (client, sem props); `callAction<T>(invoke: () => Promise<ActionResult<T>>): Promise<ActionResult<T>>` — passthrough no sucesso; em throw retorna `{ ok: false, error: { code: "OFFLINE", message: "Sem conexão. Tente novamente." } }`.
- **NÃO envolver** actions que redirecionam (`switchWorkspace`, `createWorkspace`, `leaveWorkspace`, forms server-action de espacos/onboarding/login) — redirect lança por design e o catch quebraria a navegação.

- [ ] **Step 1: Testes failing**

Criar `test/ui/callAction.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { callAction } from "@/lib/client/callAction";

describe("callAction", () => {
  it("passa o resultado adiante no sucesso", async () => {
    const res = await callAction(async () => ({ ok: true as const, data: { id: "x" } }));
    expect(res).toEqual({ ok: true, data: { id: "x" } });
  });

  it("converte fetch error (offline) em ActionResult legível", async () => {
    const res = await callAction<never>(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected fail");
    expect(res.error.code).toBe("OFFLINE");
    expect(res.error.message).toBe("Sem conexão. Tente novamente.");
  });
});
```

Criar `test/ui/offlineBanner.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import { OfflineBanner } from "@/components/OfflineBanner";

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value });
}

afterEach(() => {
  cleanup();
  setOnline(true);
});

describe("OfflineBanner", () => {
  it("aparece no offline e some no online", () => {
    setOnline(true);
    render(<OfflineBanner />);
    expect(screen.queryByText(/Sem conexão/)).not.toBeInTheDocument();

    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText("Sem conexão — dados podem estar desatualizados")).toBeInTheDocument();

    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByText(/Sem conexão/)).not.toBeInTheDocument();
  });
});
```

Run: `npm test -- test/ui/callAction.test.ts test/ui/offlineBanner.test.tsx` → Expected: FAIL (módulos não existem).

- [ ] **Step 2: Implementar**

`lib/client/callAction.ts`:

```ts
import type { ActionResult } from "@/lib/actions/defineAction";

/** Chokepoint client p/ invocar actions: offline/fetch error vira ActionResult
 *  legível em vez de exceção opaca. NÃO usar com actions que redirecionam. */
export async function callAction<T>(invoke: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await invoke();
  } catch {
    return { ok: false, error: { code: "OFFLINE", message: "Sem conexão. Tente novamente." } };
  }
}
```

`components/OfflineBanner.tsx`:

```tsx
"use client";

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div aria-live="polite" className="bg-amber-600 px-3 py-1.5 text-center text-xs font-medium text-white">
      Sem conexão — dados podem estar desatualizados
    </div>
  );
}
```

Em `app/(app)/layout.tsx`, adicionar `import { OfflineBanner } from "@/components/OfflineBanner";` e renderizar `<OfflineBanner />` como primeiro filho do `<div className="min-h-dvh flex flex-col">` (acima do `<header>`).

- [ ] **Step 3: Sweep dos call sites**

Padrão: `const res = await someAction(payload)` → `const res = await callAction(() => someAction(payload))`, adicionando `import { callAction } from "@/lib/client/callAction";` em cada arquivo. Lista exata (linhas na versão pós-Tasks 5-7):

| Arquivo | Call sites |
|---|---|
| `components/QuickAddSheet.tsx` | `mutationFn: (vars) => callAction(() => createTransaction(vars) as Promise<ActionResult<{ id: string } | { count: number }>>)`; em `handleCreateCategory`: `await callAction(() => createCategory({ name, type }))` |
| `components/AccountFormSheet.tsx` | `updateAccount(payload)`, `createAccount(payload)`, `archiveAccount(payload)` |
| `components/CategoryManager.tsx` | `createCategory({...})`, `updateCategory({...})`, `archiveCategory({ id })`, `deleteCategory({ id })` |
| `components/BudgetManager.tsx` | `setCategoryBudget({ categoryId, monthlyBudgetCents: cents })` |
| `components/SinkingFundManager.tsx` | `action({ id: move.fundId, ... })` (linha ~63), `deleteSinkingFund({ id: fund.id })`, `updateSinkingFund({...})`, `createSinkingFund({...})` |
| `components/RecurringManager.tsx` | `createRecurringRule({...})`, `deleteRecurringRule({ id })` |
| `components/InvoicePayButton.tsx` | `payCardInvoice({ invoiceId, fromAccountId })` |
| `components/ConfirmBanner.tsx` | `confirmPending({ id: item.id, finalAmountCents })` |

Verificação de completude (Git Bash) — depois do sweep, nenhum call site direto sobrando nesses arquivos:

```bash
grep -rnE "= await (create|update|delete|archive|confirm|contribute|withdraw|set|pay)[A-Za-z]+\(|= await action\(" components --include="*.tsx" | grep -v callAction
```
Expected: nenhum match.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- test/ui/callAction.test.ts test/ui/offlineBanner.test.tsx` → PASS. Depois `npm test` completo (os testes de UI existentes continuam passando — `callAction` é transparente no sucesso).

- [ ] **Step 5: Gate completo**

Run: `npm test` → 0 falhas. `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso.

- [ ] **Step 6: Commit**

```bash
git add components/OfflineBanner.tsx lib/client/callAction.ts app/"(app)"/layout.tsx components test/ui/offlineBanner.test.tsx test/ui/callAction.test.ts
git commit -m "feat(fase6): OfflineBanner (online/offline) + callAction chokepoint p/ escrita offline com mensagem legivel"
```

---

### Task 17: README — Smoke test final (Fase 6) + fechamento

Critério de pronto da spec: suite verde, `tsc` 0 erro, `build` 0 erro com `public/sw.js` gerado, e o smoke manual documentado no README (executado pelo USUÁRIO — subagents validam build/teste, não navegação real).

**Files:**
- Modify: `README.md` (append no fim)

- [ ] **Step 1: Append no `README.md`**

```markdown
## Smoke test (Fase 6 — final)

> `npm run build && npm start` (produção — o SW não roda em dev). Consolida também os itens ainda pendentes dos smokes das Fases 1–5 acima.

- [ ] **Instalável:** Chrome sinaliza instalação (ícone na omnibox); instalar no desktop (e Android se disponível; iPhone: Compartilhar → Adicionar à Tela de Início no Safari).
- [ ] **Offline básico:** visitar dashboard/lançamentos/contas → modo avião → reabrir: telas aparecem com banner "Sem conexão — dados podem estar desatualizados"; tela nunca visitada cai em `/~offline` com "Tentar de novo"; tentar salvar um lançamento falha com "Sem conexão. Tente novamente.".
- [ ] **Dark mode:** alternar Claro/Escuro/Sistema no Perfil; reload sem flash em qualquer combinação; gráficos (projeção, donut, categoria no tempo) legíveis no escuro; status bar acompanha o tema.
- [ ] **iPhone instalado:** BottomNav com respiro acima do home indicator; ícone correto na home screen (não screenshot).
- [ ] **Seletor de espaço:** trocar espaço pelo dropdown novo → dados trocam; "Gerenciar espaços" navega pra tela Espaços.
- [ ] **Hub Mais:** as 6 entradas navegam; Perfil mostra nome/e-mail/foto do Google; **Sair** desloga e limpa o cache (reabrir offline após sair NÃO mostra telas financeiras).
- [ ] **Drill-down:** tap em fatia/linha do donut abre o extrato filtrado da categoria (status Todos); "Sem categoria" não navega.
- [ ] **Dívidas quitadas:** promover subcategoria a raiz (editar → pai "— raiz —"); criar categoria pelo form do QuickAdd (sem prompt()); pagar fatura e arquivar conta com dialog próprio; fatura vencida some de "Próximas faturas"; "Fecha em Xd" nunca negativo.
- [ ] **Fases 1–5:** revisitar os checkboxes ainda abertos dos smokes anteriores.
```

- [ ] **Step 2: Gate final da fase**

Run: `npm test` → 0 falhas (~238 testes: 208 da Fase 5 + ~30 novos). `npx tsc --noEmit` → 0 erros. `npm run build` → sucesso com `public/sw.js` gerado.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs(fase6): smoke test final (instalavel + offline + dark + polish + drill-down + dividas)"
```

- [ ] **Step 4: Review whole-branch**

Rodar o review de branch inteira (decisão 9 da spec: subagent-driven com review por task + review final). Pontos de atenção pro reviewer: sweep de tokens sem sobra neutra; `callAction` não envolvendo actions que redirecionam; `.gitignore` cobrindo os artefatos do Serwist; nenhum `any` novo.

---

## Self-review (executado na escrita do plano)

- **Cobertura da spec:** §1 PWA → Tasks 15-16; §2 dark mode → 9-10; §3 polish → 11-14; §4 drill-down → 8; §5 dívidas 1-12 → Tasks 6 (1, 10), 5 (2), 1 (3, 4), 4 (5), 2 (6, 7, 9), 3 (8), 7 (11, 12); Erros → mensagens exatas nas Tasks 1 e 16 + `/~offline` na 15; Testes → ~30 novos distribuídos; Critério de pronto → Task 17.
- **Achado divergente da spec (documentado na Task 2):** o filtro `dueDate >= hoje` da dívida 6 já existe desde a Fase 3 — a task escreve o teste de regressão e NÃO mexe no código se ele passar.
- **Consistência de nomes entre tasks:** `wouldCreateCycle` (T1), `getSinkingFundEntriesByFund` (T3), `ConfirmDialog` (T5→T5), tokens `bg-card`/`border-border`/`text-foreground`/`text-muted-foreground`/`bg-muted`/`text-background` (T9→T10-16), `ThemeToggle` (T10→T13), `clearSwCaches`/`logout` (T13), `callAction` (T16) — conferidos.
- **Sem placeholders:** todo step de código tem o código; comandos com expected explícito.
