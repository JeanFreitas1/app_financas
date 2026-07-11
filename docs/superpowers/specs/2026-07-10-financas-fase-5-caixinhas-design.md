# Fase 5 — Caixinhas (sinking funds) — Design (spec)

**Goal:** Reserva **virtual** por espaço para custos verdadeiros (IPVA, seguro, presente de fim de ano): criar caixinha com meta + contribuição mensal, **contribuição automática on-demand** (sem cron), aportes e resgates manuais, **extrato por caixinha** (ledger auditável) e **disponível ajustado**: `disponivel = consolidado − faturasDevidas − reservadoEmCaixinhas`. Tela "Caixinhas" sob Mais + ajuste no widget de saldo do dashboard.

**Não-objetivos (deferidos):** fluxo integrado resgate+despesa (resgate só libera a reserva; o gasto real é lançado normalmente pelo quick-add); mover dinheiro real entre contas; hint "quanto falta por mês até o dueDate"; notificações; edição/estorno de entries (correção = movimentação contrária via contribuir/resgatar).

## Decisões (brainstorming)

1. **Contribuição automática on-demand** — materializada no load (dashboard/tela Caixinhas), padrão dos motores existentes (`generateDueOccurrences`/`matureCardInvoices`). Se o app ficar N meses fechado, ao abrir materializa os N meses. **O mês de criação da caixinha conta** (criar em julho → contribuição de julho já entra).
2. **Pausar = `monthlyContributionCents` 0** — sem toggle extra; editar o valor mensal para 0 pausa a automática.
3. **Para na meta, exato** — contribuição automática do mês = `min(mensal, meta − saldo)`; a última é parcial pra fechar exato. Aporte **manual** pode ultrapassar a meta (é livre).
4. **Resgate simples (desacoplado)** — `withdrawSinkingFund` só reduz a reserva (disponível sobe). A despesa real é uma `Transaction` normal, lançada separadamente.
5. **Ledger `SinkingFundEntry`** — cada movimentação (AUTO | CONTRIBUTION | WITHDRAWAL) é uma linha imutável; **saldo da caixinha = derivado por SUM** (mesma filosofia do saldo de conta via signed-SUM). A coluna `currentCents` é **dropada** (evita drift; ledger é a fonte de verdade).
6. **Extrato simples na UI** — tap no card da caixinha abre a lista de movimentações (data, tipo, valor). Sem filtros/paginação.
7. **Após resgate, a automática retoma** — resgatar libera espaço abaixo da meta e o mês seguinte volta a contribuir (comportamento clássico p/ despesa anual recorrente: IPVA todo ano). Não quer? pausa (mensal 0) ou exclui a caixinha. **(Decisão confirmada pós-review 2026-07-11:** a retomada segue a semântica de backfill da decisão 1 — meses parados desde o último AUTO, seja por meta cheia ou por pausa, são materializados de uma vez na retomada, capados pela meta. É intencional, não bug.)
8. **Migration necessária**: enum + tabela `SinkingFundEntry` + RLS; `ALTER` na `SinkingFund` (add `createdAt`, drop `currentCents`). Tabelas tenant: 7 → 8.

## Arquitetura & invariantes (travadas das Fases 1–4)

- Camadas: domínio puro (`lib/domain/*`) → núcleo `*With(db, ws)` (recebe `db` escopado, não abre transação) → action via `defineAction` (zod → `withWorkspace`+RLS → `ActionResult`) → `lib/data/*` (`server-only`, wrapper abre `withWorkspace` só p/ RSC) → UI.
- **Dinheiro = centavos inteiros (`Int`)**; nunca float no domínio/actions; conversão reais↔centavos só na borda da UI (`reaisToCents`/`formatCents`).
- **Datas a meio-dia SP**; mês = `"YYYY-MM"` (`todayInSP().slice(0,7)` = mês corrente; `monthKeyOf(date)` em `lib/domain/projection.ts`).
- **`$queryRaw` fura a tenant extension** → todo SQL bruto leva `workspaceId` **explícito** no `WHERE`/`JOIN`; cast `(db as unknown as PrismaClient)`, **nunca** `any`.
- **ESLint `no-explicit-any` é ERRO no build.** Gate de toda task de código: **`npm test` + `npx tsc --noEmit` + `npm run build`** (os três).
- Multi-tenant: `findUnique`/`update`/`delete` by-id dependem da RLS dentro de `withWorkspace`; nunca passar `workspaceId` manual no client escopado.
- `app_user` é **dono do schema** (roda as migrations) → tabela nova **não precisa de GRANT**; precisa de `ENABLE`+`FORCE` RLS + policy `tenant_isolation` (FORCE se aplica ao dono — é o que fecha o app).
- Testes de action/data mockam só `../../lib/workspace` (`requireWorkspace`); seed via `seedTwoWorkspaces()`.

## Semântica (precisa)

Para uma caixinha `f` e mês corrente `M` (chave `"YYYY-MM"` no fuso SP):

- **saldo(f)** = `SUM(CASE WHEN kind='WITHDRAWAL' THEN -amountCents ELSE amountCents END)` sobre as entries de `f` (AUTO e CONTRIBUTION somam, WITHDRAWAL subtrai). Nunca fica negativo (garantido pela validação do resgate).
- **reservado(ws)** = Σ saldo(f) das caixinhas do espaço.
- **disponivel = consolidado − faturasDevidas − reservado.** Consolidado, saldo por conta e projeção mensal **não mudam** (caixinha é virtual — o dinheiro continua na conta).
- **Contribuição automática do mês m**: `min(monthlyContributionCents, max(0, targetCents − saldoAntesDe_m))`; se 0, não gera entry.
- **Meses pendentes**: de `max(mês de createdAt, mês seguinte ao último AUTO)` até `M`, inclusive. Sem AUTO anterior → começa no mês de criação. Última AUTO em `M` → nada a gerar.
- **`monthlyContributionCents = 0`** (pausada) → não gera nada. **saldo ≥ meta** → não gera nada.
- **Interleaving com manuais**: o plano usa o saldo real no momento da geração (aportes e resgates manuais contam pro cap). Meses atrasados são simulados em sequência, cada um capado pelo acumulado.
- **Idempotência/concorrência**: `@@unique([fundId, monthKey])` + `createMany({ skipDuplicates })`. `monthKey` é preenchido **só** nas AUTO ("YYYY-MM"); manuais têm `monthKey NULL` — NULLs não colidem no unique do Postgres, então manuais se repetem à vontade e AUTO fica única por mês.
- **Meta reduzida abaixo do saldo** (via update): permitido — caixinha fica "completa", automática para; nada é estornado.

## Modelo de dados (migration)

```prisma
enum SinkingFundEntryKind {
  AUTO          // contribuição mensal automática (motor)
  CONTRIBUTION  // aporte manual (inclui o depósito inicial do create)
  WITHDRAWAL    // resgate manual
}

model SinkingFundEntry {
  id          String               @id @default(cuid())
  workspaceId String
  fundId      String
  kind        SinkingFundEntryKind
  amountCents Int                  // sempre positivo; sinal vem do kind
  monthKey    String?              // "YYYY-MM" só p/ AUTO; NULL nas manuais
  createdAt   DateTime             @default(now())
  fund        SinkingFund          @relation(fields: [fundId], references: [id], onDelete: Cascade)
  workspace   Workspace            @relation(fields: [workspaceId], references: [id], onDelete: Cascade)

  @@unique([fundId, monthKey])
  @@index([workspaceId])
}
```

`SinkingFund` ganha `createdAt DateTime @default(now())` (âncora do 1º mês da automática) e relação `entries SinkingFundEntry[]`; **perde `currentCents`**. (`Workspace` ganha a relação `sinkingFundEntries`.)

Migration (uma só):
- `CREATE TYPE "SinkingFundEntryKind"`, `CREATE TABLE "SinkingFundEntry"` + FKs (Cascade) + unique `(fundId, monthKey)` + index `(workspaceId)`. Index dedicado em `fundId` é desnecessário (prefixo do unique já serve).
- `ALTER TABLE "SinkingFund" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;` e `DROP COLUMN "currentCents"` (coluna nunca foi consumida — Fase 5 seria o 1º uso).
- RLS na `SinkingFundEntry`: `ENABLE` + `FORCE` + `CREATE POLICY tenant_isolation ... FOR ALL USING ("workspaceId" = app_current_workspace_id()) WITH CHECK (idem)` — mesmo padrão/função da migration `enable_rls` da Fase 0.

## Domínio puro — `lib/domain/sinkingFund.ts`

```ts
export type PlannedContribution = { monthKey: string; amountCents: number };

export function planAutoContributions(input: {
  createdAtMonthKey: string;      // mês de criação da caixinha (SP)
  lastAutoMonthKey: string | null; // maior monthKey AUTO já gravado, ou null
  nowMonthKey: string;            // mês corrente (SP)
  monthlyCents: number;
  targetCents: number;
  currentCents: number;           // saldo atual (SUM do ledger)
}): PlannedContribution[];

export type SinkingFundStatus = "completa" | "em-andamento" | "pausada";

export function summarizeSinkingFund(input: {
  targetCents: number;
  currentCents: number;
  monthlyCents: number;
}): { pct: number; faltamCents: number; status: SinkingFundStatus };
```

Regras de `planAutoContributions`: início = `max(createdAtMonthKey, lastAutoMonthKey ? nextMonthKey(lastAutoMonthKey) : createdAtMonthKey)` (mesma regra da seção Semântica); itera até `nowMonthKey` inclusive; cada mês contribui `min(monthlyCents, max(0, targetCents − acumulado))` (acumulado começa em `currentCents` e soma as planejadas); pula/para em contribuição 0; `monthlyCents ≤ 0` → `[]`; início > `nowMonthKey` → `[]`. Iteração de meses por aritmética pura de `"YYYY-MM"` (helper `nextMonthKey` — sem `Date`, sem fuso).

Regras de `summarizeSinkingFund`: `pct = round(current/target*100)` clamp [0,100] (barra não passa de 100); `faltamCents = max(0, target − current)`; status: `completa` se `current ≥ target`, senão `pausada` se `monthlyCents === 0`, senão `em-andamento`.

## Validação — `lib/validation/sinkingFunds.ts`

```ts
export const createSinkingFundSchema = z.object({
  name: z.string().min(1).max(60),
  targetCents: z.number().int().positive(),
  monthlyContributionCents: z.number().int().min(0), // 0 = pausada
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  initialCents: z.number().int().min(0).optional(),  // "já tenho X guardado"
});
export const updateSinkingFundSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60).optional(),
  targetCents: z.number().int().positive().optional(),
  monthlyContributionCents: z.number().int().min(0).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), // null = limpar
});
export const sinkingFundAmountSchema = z.object({ id: z.string().min(1), amountCents: z.number().int().positive() }); // contribute/withdraw
export const deleteSinkingFundSchema = z.object({ id: z.string().min(1) });
```

`dueDate` string → `Date` a meio-dia SP na action (mesmo padrão das transações).

## Actions — `lib/actions/sinkingFunds.ts` (todas via `defineAction`; cada action = 1 transação → writes atômicos)

| Action | Regras |
|---|---|
| `createSinkingFund` | cria a caixinha; se `initialCents > 0`, cria junto entry `CONTRIBUTION` (mesma transação) |
| `updateSinkingFund` | `findUnique` (RLS escopa) → patch nome/meta/mensal/dueDate; campos `undefined` não tocam (padrão `=== undefined` da Fase 2); mensal 0 pausa |
| `deleteSinkingFund` | `delete` by-id (RLS); entries somem via Cascade; reserva liberada; confirmação fica na UI |
| `contributeSinkingFund` | `findUnique` → entry `CONTRIBUTION` (`monthKey: null`); **pode** ultrapassar a meta |
| `withdrawSinkingFund` | `findUnique` → lê saldo (SUM) → `amountCents > saldo` → erro "Saldo insuficiente na caixinha"; senão entry `WITHDRAWAL` (`monthKey: null`) |

Cross-workspace: `findUnique` dentro do `withWorkspace` + RLS → null → `ok:false` (2 camadas de sempre).

## Motor — `lib/sinkingFund/generate.ts`

- **`ensureSinkingFundContributionsWith(db, ws)` (núcleo)**: lê caixinhas + saldos (SUM) + último `monthKey` AUTO por caixinha; roda `planAutoContributions` para cada; insere todas as entries AUTO planejadas com **`createMany({ skipDuplicates })`** (idempotente pela unique; dois loads concorrentes não duplicam mês).
- **`ensureSinkingFundContributions(ws)` (wrapper)**: abre `withWorkspace` próprio; **só para RSC**, nunca de dentro de action.
- Disparado no load de `app/(app)/dashboard/page.tsx` (junto de `generateDueOccurrences`/`matureCardInvoices`) e de `app/(app)/mais/caixinhas/page.tsx`.

## Camada de dados — `lib/data/sinkingFunds.ts` (`server-only`)

- `type SinkingFundWithBalance = SinkingFund & { currentCents: number }`.
- **`sinkingFundsWithBalanceWith(db, ws)` (núcleo)** + **`getSinkingFunds(ws)` (wrapper RSC)**: `FROM "SinkingFund" f LEFT JOIN "SinkingFundEntry" e ON e."fundId" = f.id AND e."workspaceId" = f."workspaceId" WHERE f."workspaceId" = ${ws} GROUP BY f.id` com o signed-SUM; `Number()` nos agregados; ordena por `createdAt` asc.
- **`reservedCentsWith(db, ws)` (núcleo)**: Σ dos saldos (signed-SUM direto na `SinkingFundEntry` com `workspaceId` explícito) — consumido pelo cálculo do disponível.
- **`getSinkingFundEntries(ws, fundId)`**: extrato via `findMany` do client escopado (sem raw SQL — relação direta), `orderBy createdAt desc`.
- **Disponível ajustado + quitação de dívida da Fase 3**: extrair helper **`invoiceDueCentsWith(db, ws, accounts)`** com o bloco `cards→derived→devido` hoje duplicado em `getConsolidatedBalance` (`lib/data/accounts.ts`) e `getBalanceWithForecast` (`lib/data/projection.ts`); os dois passam a calcular `disponivel = consolidado − devido − reservado` (chamando `reservedCentsWith`).

## UI

- **`app/(app)/mais/caixinhas/page.tsx`** (RSC): `requireWorkspace` → `ensureSinkingFundContributions` → `getSinkingFunds` → `<SinkingFundManager funds=... />`.
- **`components/SinkingFundManager.tsx`** (`"use client"`): lista de cards — nome, barra de progresso (`pct` de `summarizeSinkingFund`), `saldo / meta` (`formatCents`), mensal, dueDate (dd/mm/aaaa) e badge (`completa`/`pausada`); botão "+ Nova caixinha" e edição via sheet (padrão `AccountFormSheet`; valores em reais, `reaisToCents`; criar aceita depósito inicial); ações **Contribuir**/**Resgatar** (input em reais; erro da action exibido com `role="alert"`); **Excluir** com confirmação (`confirm()` nativo — consistente com o app; troca global por dialog segue deferida); **tap no card abre o extrato** (sheet com lista: data, rótulo por kind — "Automática"/"Aporte"/"Resgate" — e valor com sinal; p/ AUTO a data exibida é o **mês de competência** (`monthKey`, ex: "jul/2026"), não o `createdAt` — entries materializadas com atraso mostram o mês certo; manuais mostram `createdAt` dd/mm). Mutações → `onSuccess` invalida + `router.refresh()` (padrão do app).
- **Link "Caixinhas"** no hub `app/(app)/mais/espacos/page.tsx` (junto de Orçamento/Recorrências/Categorias).
- **Dashboard** (`app/(app)/dashboard/page.tsx`): adiciona `ensureSinkingFundContributions` ao lado dos outros motores; `BalanceCard` continua recebendo `disponivel` — que agora vem descontando caixinhas — e o sublabel passa a dizer "após faturas e caixinhas". Nenhum widget novo.

## Erros

- Resgate acima do saldo → `ok:false` "Saldo insuficiente na caixinha".
- Ids inexistentes/cross-WS → `findUnique` null → `ok:false` (nunca vaza existência de recurso de outro espaço).
- Valores não-positivos (contribute/withdraw) e meta ≤ 0 → barrados pelo zod.
- Lista vazia → estado vazio amigável ("Crie sua primeira caixinha…").

## Testes

- **Domínio** (`test/domain/sinkingFund.test.ts`): `planAutoContributions` — sem AUTO anterior gera desde o mês de criação; cap exato com última parcial (meta 1200, mensal 500 → 500/500/200); mensal 0 → []; saldo ≥ meta → []; N meses atrasados de uma vez; último AUTO = mês corrente → []; aporte manual alto reduz a próxima AUTO (cap via `currentCents`); `nextMonthKey` vira ano. `summarizeSinkingFund` — pct clamp 100, status completa/pausada/em-andamento.
- **Motor** (`test/sinkingFund/generate.test.ts`): rodar 2× não duplica (idempotência via unique+skipDuplicates); gera para várias caixinhas; não gera p/ cheia nem pausada; não vaza entre workspaces.
- **Actions** (`test/actions/sinkingFunds.test.ts`): create com/sem `initialCents` (entry criada na mesma transação); contribute; withdraw rejeita > saldo (e o saldo não muda); update mensal→0 pausa; delete cascade (entries somem); cross-WS → `ok:false`.
- **Dados** (`test/data/sinkingFunds.test.ts`): saldo por SUM com os 3 kinds; `reservedCentsWith`; `disponivel` desconta reservado em `getConsolidatedBalance` **e** `getBalanceWithForecast` (atualizar os testes existentes desses dois).
- **Isolamento**: `SinkingFundEntry` entra no teste parametrizado de `test/isolation/all-models.test.ts` (7 → 8 models; factory da `SinkingFund` já não usa `currentCents`).
- **UI** (jsdom + RTL): `SinkingFundManager` cria caixinha com centavos certos; resgate exibe erro da action; extrato renderiza os kinds.
- **Gate por task**: `npm test` + `npx tsc --noEmit` + `npm run build`.

## Critério de pronto

- Suite verde (incluindo os novos), `tsc` 0 erro, `build` 0 erro.
- Critério da spec-mãe (§8): "criar caixinha de IPVA e ver disponível descontar" ✓.
- Checklist de smoke manual no README (seção "Smoke test (Fase 5 — Caixinhas)"): criar caixinha (meta + mensal) → contribuição do mês entra sozinha e o disponível do dashboard desconta; aporte manual soma; resgate acima do saldo é bloqueado; resgate válido libera o disponível; extrato lista as movimentações com rótulos certos; pausar (mensal 0) e ver badge; excluir caixinha devolve o disponível.

## Itens deferidos (próximas fases / oportunístico)

- Fluxo integrado resgate+despesa (atalho "resgatar e lançar gasto").
- Hint "precisa de R$X/mês pra fechar até o dueDate" (dueDate hoje é só informativo).
- Edição/estorno de entry (correção = movimentação contrária).
- `BudgetOverride` por mês; rollup de subcategorias (herdados da Fase 4).
- Minors abertos dos reviews das Fases 1–4 (ver memória/ledger).
