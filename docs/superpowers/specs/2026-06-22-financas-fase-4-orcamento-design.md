# Fase 4 — Orçamento por categoria — Design (spec)

**Goal:** Permitir definir um orçamento mensal por categoria de despesa e acompanhar **orçado vs realizado** (mês corrente) + **projeção temporal** (histórico "categoria no tempo" e "ritmo do mês — vai estourar?"). Substitui os 2 placeholders do dashboard ("Orçado vs realizado", "Categoria no tempo") por widgets reais e adiciona uma tela "Orçamento".

**Não-objetivos (deferidos):** orçamento por mês via `BudgetOverride` (este mês ≠ padrão); rollup de subcategorias (pai soma filhas); meta de receita; alertas/notificações.

## Decisões (brainstorming)

1. **Orçar = `Category.monthlyBudgetCents`** (valor padrão que vale todos os meses). `BudgetOverride` existe no schema mas **fica deferido** — não é usado nesta fase.
2. **Sem rollup** — orçado e realizado casam pelo `categoryId` **exato** da transação (consistente com `getCategorySpend`).
3. **Só categorias de DESPESA** (`type = EXPENSE`) recebem orçamento (`monthlyBudgetCents` é teto de gasto).
4. **Projeção determinística (PENDING-based)** — sem extrapolação por ritmo.
5. **UI**: tela "Orçamento" dedicada sob "Mais" (espelha Recorrências) + 2 widgets no dashboard.
6. **Sem migration** — `monthlyBudgetCents` e `BudgetOverride` já existem no schema.

## Arquitetura & invariantes (travadas das Fases 1–3)

- Camadas: domínio puro (`lib/domain/*`) → núcleo `*With(db, ws)` (recebe `db` escopado, não abre transação) → action via `defineAction` (zod → `withWorkspace`+RLS → `ActionResult`) → `lib/data/*` (`server-only`, wrapper abre `withWorkspace` só p/ RSC) → UI.
- **Dinheiro = centavos inteiros (`Int`)**; nunca float no domínio/actions; conversão reais↔centavos só na borda da UI (`reaisToCents`/`parseBRLToCents`/`formatCents`/`centsToReais`).
- **Datas a meio-dia SP**; mês = `"YYYY-MM"`; `todayInSP().slice(0,7)` = mês corrente. Agregação por competência usa `to_char(t.date,'YYYY-MM')` (timestamp gravado a 15:00 UTC ⇒ mês do timestamp == mês SP).
- **`$queryRaw` fura a tenant extension** → todo SQL bruto leva `workspaceId` **explícito** no `WHERE`; cast `(db as unknown as PrismaClient)`, **nunca** `any`.
- **ESLint `no-explicit-any` é ERRO no build.** Gate de toda task de código: **`npm test` + `npm run build` + `npx tsc --noEmit`** (os três).
- Multi-tenant: `update`/`findUnique` by-id dependem da RLS dentro de `withWorkspace`; nunca passar `workspaceId` manual.
- Testes de action/data mockam só `../../lib/workspace` (`requireWorkspace`); seed via `seedTwoWorkspaces()`.

## Semântica (precisa)

Para uma categoria de despesa `c` e o mês corrente `M`:

- **orçado(c)** = `c.monthlyBudgetCents ?? 0`.
- **realizado(c, M)** = soma de `Transaction.amountCents` onde `type=EXPENSE`, `status=CLEARED`, `categoryId=c.id`, `to_char(date,'YYYY-MM')=M`. (= `getCategorySpend`, já existente; **inclui compras de cartão** por competência.)
- **pendentes(c, M)** = soma análoga com `status=PENDING` (despesas futuras/estimativas do mês ainda não confirmadas).
- **projetado(c, M)** = realizado + pendentes.
- **status**: `over` se realizado > orçado (já estourou); senão `warn` se projetado ≥ orçado e orçado > 0 (vai estourar); senão `ok`. Categoria sem orçamento (orçado=0) → status `none`/sem barra.

## Modelo de dados

Sem migration. Usa `Category.monthlyBudgetCents Int?` (null/0 = sem orçamento). `BudgetOverride` permanece no schema, **não usado** nesta fase.

## Domínio puro — `lib/domain/budget.ts`

```ts
export type BudgetStatus = "none" | "ok" | "warn" | "over";

export function summarizeBudgetRow(input: {
  orcadoCents: number;
  realizadoCents: number;
  projetadoCents: number;
}): {
  pct: number;            // realizado/orçado * 100, clamp 0..100 (0 se orçado=0)
  projetadoPct: number;   // projetado/orçado * 100, clamp 0..100
  restanteCents: number;  // orçado - realizado (pode ser negativo)
  status: BudgetStatus;
};
```

Regras: orçado=0 → `{ pct:0, projetadoPct:0, restanteCents:0, status:"none" }`. `over` = realizado>orçado; `warn` = projetado≥orçado (e não over); senão `ok`. `pct`/`projetadoPct` arredondados (`Math.round`) e limitados a [0,100] (a barra não passa de 100; o status comunica o estouro).

## Validação — `lib/validation/budgets.ts`

```ts
export const setCategoryBudgetSchema = z.object({
  categoryId: z.string().min(1),
  monthlyBudgetCents: z.number().int().min(0), // 0 = remover orçamento
});
```

## Action — `lib/actions/budgets.ts`

```ts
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

(`monthlyBudgetCents = 0` grava `null` = sem orçamento; consistente com `?? 0` na leitura.)

## Camada de dados — `lib/data/budgets.ts` (`server-only`)

- `type BudgetRow = { categoryId; name; icon; color; orcadoCents; realizadoCents; projetadoCents }`.
- **`budgetOverviewWith(db, ws, month)` (núcleo)** + **`getBudgetOverview(ws, month?=mêsAtual)` (wrapper RSC)**: lista **todas as categorias de despesa não-arquivadas** (mesmo com orçado=0 **e** gasto=0, p/ a tela permitir definir) com orçado (`monthlyBudgetCents ?? 0`), realizado (CLEARED) e projetado (CLEARED+PENDING).
  - **Base da query = `Category` (não `Transaction`)**, senão categorias sem gasto somem. Esboço: `FROM "Category" c LEFT JOIN "Transaction" t ON t."categoryId"=c.id AND t."workspaceId"=c."workspaceId" AND to_char(t.date,'YYYY-MM')=${month} AND t.type='EXPENSE' WHERE c."workspaceId"=${ws} AND c.type='EXPENSE' AND c.archived=false GROUP BY c.id, c.name, c.icon, c.color, c."monthlyBudgetCents"`.
  - **O filtro de mês/tipo fica no `ON` do JOIN** (não no `WHERE`) — no `WHERE` ele dropparia categorias sem transações no mês.
  - `realizadoCents = COALESCE(SUM(CASE WHEN t.status='CLEARED' THEN t."amountCents" ELSE 0 END),0)::int`; `projetadoCents = COALESCE(SUM(CASE WHEN t.status IN ('CLEARED','PENDING') THEN t."amountCents" ELSE 0 END),0)::int`; `orcadoCents = COALESCE(c."monthlyBudgetCents",0)`. `Number()` em todos. `workspaceId` explícito; cast `(db as unknown as PrismaClient)`. Ordena por realizado desc.
- **`getCategoryMonthlySpend(ws, months=6)`**: realizado (EXPENSE, CLEARED) por `(categoryId, month)` nos últimos `months` meses (inclui o atual). `$queryRaw` com `workspaceId` explícito, `to_char(date,'YYYY-MM')`, janela via `date >= (primeiro dia do mês inicial, noon SP)`. Retorna `{ categoryId, name, month, totalCents }[]` (só categorias de despesa, via `JOIN "Category"`). O client agrupa em séries por categoria.

## UI

- **`app/(app)/mais/orcamento/page.tsx`** (RSC): `requireWorkspace` → `getBudgetOverview(ws)` → `<BudgetManager rows=... />`.
- **`components/BudgetManager.tsx`** (`"use client"`): lista categorias de despesa; cada linha mostra nome, barra de progresso (realizado/orçado, marca de projetado), valores `formatCents`, e input editável de orçamento (reais, `reaisToCents`) com salvar → `setCategoryBudget` → `router.refresh()`; estados de erro com `role="alert"`. Categoria sem orçamento aparece com campo vazio p/ definir.
- **Link "Orçamento"** no hub `app/(app)/mais/espacos/page.tsx` (seção Configurações, ao lado de Recorrências/Categorias).
- **Dashboard** (`app/(app)/dashboard/page.tsx`): substituir os 2 `PlaceholderCard` "Fase 4" por:
  - **`components/BudgetVsActualCard.tsx`** (server): recebe as `BudgetRow` com orçado>0; barra orçado/realizado + marca projetado; rótulo de alerta quando `status==="warn"|"over"`; vazio → "Defina orçamentos em Mais → Orçamento".
  - **`components/CategoryOverTimeCard.tsx`** (`"use client"`, Recharts): seletor de categoria (default = maior gasto no período), barras do realizado mês a mês (6 meses). `cents/100` só no eixo (nunca persistido).
- Dashboard passa a chamar `getBudgetOverview` e `getCategoryMonthlySpend` no `Promise.all`.

## Erros

- `setCategoryBudget`: categoria inexistente/cross-WS → `ok:false` (RLS → findUnique null → throw → ActionResult erro); categoria não-EXPENSE → erro de mensagem clara.
- Widgets/tela com listas vazias → estados vazios amigáveis.

## Testes

- **Domínio**: `test/domain/budget.test.ts` — `summarizeBudgetRow` casos: orçado=0→none; realizado<orçado & projetado<orçado→ok; projetado≥orçado→warn; realizado>orçado→over; clamp de pct em 100.
- **Validação**: `test/validation/schemas.test.ts` (ou novo) — aceita `monthlyBudgetCents` 0 e positivo; rejeita negativo.
- **Action**: `test/actions/budgets.test.ts` — `setCategoryBudget` grava `monthlyBudgetCents`; 0 → null; rejeita categoria de receita; cross-WS → ok:false.
- **Dados**: `test/data/budgets.test.ts` — `getBudgetOverview` (orçado/realizado/projetado: cria categoria com budget, 1 EXPENSE CLEARED e 1 PENDING no mês, confere os 3 valores; cartão entra no realizado); `getCategoryMonthlySpend` (janela de meses correta) + **isolamento WS_A não vê WS_B**.
- **UI** (jsdom + RTL, `afterEach(cleanup)`): `BudgetManager` envia `setCategoryBudget` com centavos certos; `CategoryOverTimeCard` troca de categoria. (Manter pristino; RTL boilerplate como nas Fases 2/3.)
- **Gate por task**: `npm test` + `npx tsc --noEmit` + `npm run build`.

## Critério de pronto

- Suite verde (incluindo os novos), `tsc` 0 erro, `build` sem erro (ESLint `no-explicit-any` incluído).
- Checklist de smoke manual no README (seção "Smoke test (Fase 4 — Orçamento)"): definir orçamento numa categoria; ver orçado vs realizado no dashboard refletir um gasto; estourar (gasto>orçado) mostra alerta; uma despesa PENDING futura empurra o "projetado"; "Categoria no tempo" mostra os meses; categoria de receita não aparece em Orçamento.

## Itens deferidos (próximas fases / oportunístico)

- `BudgetOverride` por mês ("este mês é diferente") — model já existe.
- Rollup de subcategorias (pai soma filhas).
- Meta de receita / orçamento de income.
- Minors abertos do review da Fase 3 (ver memória/ledger).
