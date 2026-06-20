# Fase 1 — Núcleo (Design / Spec)

- **Data:** 2026-06-20
- **Fase:** 1 de 6 (Núcleo)
- **Pré-requisito:** Fase 0 (Base + Espaços) completa e mergeada no master.
- **Referências:** `especificacao-financas-mvp.md` (spec do MVP), `docs/superpowers/specs/2026-06-17-financas-fase-0-base-espacos-design.md`.

---

## 1. Objetivo

Entregar o **núcleo do domínio financeiro**, escopado por espaço: contas de ativo, categorias, lançamento manual (despesa / receita / transferência), extrato e saldo consolidado — com a UX-headline (quick-add em <5s) já polida.

**Critério de pronto (spec do MVP):** "Lançar despesa/receita, transferir, ver saldo certo (escopado ao espaço)."

---

## 2. Decisões travadas (brainstorming 2026-06-20)

1. **Altitude:** experiência completa — quick-add polido (<5s) com **optimistic update (TanStack Query)** e defaults inteligentes. Não é só backend.
2. **Categorias:** **seed de padrões pt-BR por espaço** + criação **inline** no quick-add.
3. **Isolamento:** **mantém a RLS** (defense-in-depth de 2 camadas da Fase 0). A remoção do GUC/RLS foi avaliada e **descartada** — o custo difícil já está pago/testado e fecha by-id + SQL cru, que a extension sozinha deixa passar.
4. **Blindagem:** **"tudo agora"** — fundacionais + middleware + cosméticos/PWA-metadata + teste de concorrência da GUC.

> **Nota de revisão (2026-06-20):** o review adversarial derrubou o **FK composto same-tenant** como mecanismo (ver §5.2). A *garantia* (Transaction nunca referencia conta/categoria de outro espaço) é mantida, mas via **validação na action + RLS**, não via FK no banco.

---

## 3. Escopo

### 3.1 Dentro da Fase 1
- Contas de ativo (`CHECKING/SAVINGS/CASH`): CRUD + arquivar + saldo por conta.
- Categorias (`EXPENSE|INCOME`, hierarquia): CRUD + seed padrão + criação inline.
- Lançamentos manuais (`EXPENSE/INCOME/TRANSFER`, só `CLEARED`): CRUD + extrato com filtros.
- Transferência entre contas (par espelhado).
- Saldo consolidado escopado ao espaço.
- UI: navegação (5 abas), quick-add polido, Lançamentos, Contas, dashboard mínimo, gestão de Categorias.
- Blindagem de base (§8).

### 3.2 Fora (deferido — ver Roadmap no `README.md`)
- `PENDING` / data futura / projeção / recorrência / `RecurringRule.@relation` → **Fase 2**.
- `CREDIT_CARD` / fatura / parcelamento → **Fase 3**.
- UI de orçamento (`monthlyBudgetCents`) → **Fase 4**.
- Caixinhas → **Fase 5**.
- Dashboard completo (7 widgets) + service worker/offline → **Fase 6**.
- Envio de e-mail de convite (segue link-only).

---

## 4. Arquitetura & convenções

### 4.1 Chokepoint de domínio — `defineAction`

Toda server action de domínio passa por **um** helper, eliminando improviso de auth/escopo/erro:

```ts
// lib/actions/defineAction.ts (esboço)
type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

defineAction(inputSchema, async (db, ctx, input) => { ... }): (raw) => Promise<ActionResult<T>>
```

Fluxo interno: `requireWorkspace()` → `ctx { workspaceId, role, userId }` → `inputSchema.parse(raw)` (erro estruturado por campo se inválido) → `withWorkspace(ctx.workspaceId, db => handler(db, ctx, input))` → `try/catch` converte exceção em `{ ok:false, error }`. **Nunca** propaga `throw` cru pra UI.

### 4.2 Granularidade de transação
**Um `withWorkspace` por unidade de trabalho** — uma página (RSC) envolve todas as suas leituras numa transação; uma action envolve escrita + leituras numa. Evita o imposto de "transação por query". `withWorkspace` (Fase 0) já garante o GUC transaction-local + a extension na mesma conexão. **Queries SQL cruas usam o `tx`-bound `$queryRaw` do callback** (mesma conexão/GUC) — nunca um client novo.

### 4.3 Estrutura de pastas
- `lib/domain/` — lógica **pura** (cálculo de saldo, regra de sinal, montagem de árvore de categorias). Testável sem banco.
- `lib/validation/` — schemas zod (input das actions).
- `lib/actions/{accounts,categories,transactions}.ts` — `'use server'`, finos, via `defineAction`.
- `lib/actions/{...}.core.ts` — funções puras testáveis (mantém o padrão da Fase 0).

### 4.4 Dependência nova
- **`@tanstack/react-query`** (não instalado hoje) + `QueryClientProvider` no shell `(app)`. Instalação é tarefa explícita da fase.

---

## 5. Modelo de dados (deltas mínimos)

Schema já tem `Account` / `Category` / `Transaction` — **nenhuma tabela nova**.

### 5.1 Deltas
1. **Novo campo** em `Transaction`: `transferDirection` enum `TransferDirection { OUT, IN }` **nullable** (null fora de transferência) → torna o sinal da `TRANSFER` explícito por linha e o cálculo de saldo trivial/testável.
   - *RLS:* nenhuma mudança — RLS é por tabela e `Transaction` já está coberta (`migration enable_rls`). A coluna é só mais uma coluna; a policy `tenant_isolation` continua valendo.
2. **Seed por-espaço:** `seedDefaultCategories(db, workspaceId)` chamado na **criação de espaço** (`createWorkspaceCore`) e no **bootstrap do "Pessoal"** (`lib/auth.ts`). **Roda dentro da mesma transação** da criação do espaço → naturalmente one-shot (sem upsert). O bootstrap já é guardado por `membership.count` (não reseed em re-login).
3. `monthlyBudgetCents` permanece no schema, **sem uso na UI** (Fase 4).

### 5.2 Integridade same-tenant (sem FK composto)
- **Decisão:** o FK composto `(accountId, workspaceId) → Account(id, workspaceId)` foi **descartado**: o Prisma não compartilha limpo o mesmo escalar (`workspaceId`) entre duas relações, e os FKs compostos criariam **ciclo de cascade** com a relação `Transaction → Workspace (onDelete: Cascade)` existente (exigiria `onDelete/onUpdate: NoAction` e gera complexidade desproporcional).
- **Garantia mantida via:** (a) **validação na action** — antes de inserir/editar, a action confere que `accountId` (e `categoryId`, se houver) pertencem ao espaço ativo; sob `withWorkspace` a RLS faz a busca retornar **só** recursos do espaço, então um id cross-tenant volta `null` → rejeita com erro estruturado; (b) **RLS** como rede em qualquer caminho (inclusive raw).
- Não adicionamos `@@unique([id, workspaceId])` (só fazia sentido pro FK; redundante com o PK).

### 5.3 Categorias padrão (seed pt-BR)
- **Despesa:** Alimentação, Transporte, Moradia, Contas (água/luz/internet), Saúde, Lazer, Compras, Educação.
- **Receita:** Salário, Outras receitas.
- Cada uma com `icon` + `color` default; todas editáveis/arquiváveis. Sem hierarquia no seed.

---

## 6. Regras de domínio

### 6.1 Contas
- Tipos `CHECKING/SAVINGS/CASH` (`CREDIT_CARD` **oculto** → Fase 3). Campos de cartão ficam null.
- `openingBalanceCents` = âncora (saldo real no "dia 0").
- Actions: `createAccount`, `updateAccount`, `archiveAccount`, `listAccounts` (retorna `AccountWithBalance`).
- **Ciclo de vida (archive-only):** conta **não tem hard-delete** na UI (a relação `Account → Transaction` é `onDelete: Cascade` — deletar apagaria histórico). `archived = true`:
  - some dos seletores (não aceita lançamento novo) e da lista principal (visível sob toggle "arquivadas");
  - transações históricas **preservadas**;
  - **continua contando** no saldo consolidado (o dinheiro não some ao arquivar; evita salto no número).

### 6.2 Categorias
- `type EXPENSE|INCOME`, hierarquia via `parentId` (self-relation "Sub"), `icon`/`color`.
- Actions: `createCategory`, `updateCategory`, `archiveCategory`, `deleteCategory`, `listCategoryTree(type)`.
- `monthlyBudgetCents` **não** aparece no CRUD nesta fase.
- **Ciclo de vida:** `archive` (recomendado: some dos seletores, transações mantêm o `categoryId`) **ou** `delete` (permitido — a relação é `onDelete: SetNull`, então transações ficam com `categoryId = null`, sem throw). Categoria pai com filhas: ao arquivar/deletar pai, filhas viram raiz (`parentId` já é `SET NULL`).

### 6.3 Lançamentos
- `amountCents` **sempre > 0** (validado no zod); o sinal vem do `type`.
- **Só `status = CLEARED`** na Fase 1. `PENDING` + datas futuras → Fase 2.
- **`date ≤ hoje`** (default hoje), comparado no fuso **America/Sao_Paulo** (locale do MVP) — evita "lançamento futuro CLEARED" contando no saldo antes da hora e bordas de meia-noite UTC.
- `createdByUserId = ctx.userId`.
- Actions: `createTransaction`, `updateTransaction`, `deleteTransaction`, `listTransactions(filtros: conta / categoria / período)`.
- **`update`/`delete` rejeitam linhas com `transferGroupId`** (erro estruturado) → transferências só mudam pelas actions de transferência (§6.4), pra nunca orfanar uma perna.

### 6.4 Transferências
- `createTransfer(fromAccountId, toAccountId, amountCents, date, description?)`.
- Cria **par espelhado** = 2 `Transaction` com o mesmo `transferGroupId`:
  - origem: `type=TRANSFER`, `transferDirection=OUT` (efeito −),
  - destino: `type=TRANSFER`, `transferDirection=IN` (efeito +).
- **Sem categoria** (`categoryId = null`).
- Validações: contas distintas; ambas do espaço ativo (§5.2); `amountCents > 0`; `date ≤ hoje`.
- `updateTransfer(transferGroupId, ...)` e `deleteTransfer(transferGroupId)` operam **sobre as duas pernas** (escopadas por `transferGroupId`). `updateTransfer` recompõe ambas as pernas. Se uma conta da transferência estiver arquivada, a edição é rejeitada com erro estruturado.

### 6.5 Saldo
- Função **pura e testada** `accountBalance(openingBalanceCents, txs)`:

  | type | transferDirection | efeito no saldo |
  |------|-------------------|-----------------|
  | INCOME | — | `+ amountCents` |
  | EXPENSE | — | `− amountCents` |
  | TRANSFER | IN | `+ amountCents` |
  | TRANSFER | OUT | `− amountCents` |

  Só `CLEARED` entra. Contas arquivadas entram normalmente.
- `getConsolidatedBalance(asOf?) → { consolidado, disponivel }`:
  - `consolidado = Σ saldo das contas de ativo` (cartões = 0 → Fase 3),
  - `disponivel = consolidado` (caixinhas = 0 → Fase 5).
- Implementação runtime: agregação **SQL** eficiente (assinando por `type`/`transferDirection` com `CASE`), agrupada por `accountId`, somada ao `openingBalanceCents`. Roda via **`tx.$queryRaw`** dentro de `withWorkspace` e, por ser SQL cru (não passa pela extension), **inclui `workspaceId` explicitamente** no `WHERE` (a RLS é a rede de segurança).

---

## 7. UI

- **Navegação:** bottom tab bar 5 itens — **Início · Lançamentos · (+)FAB · Contas · Mais** — religando as abas hoje mortas. Seletor de espaço no topo (já existe).
- **Quick-add** (tela mais crítica): FAB central → bottom sheet. Fluxo: **teclado numérico (valor)** → tipo → categoria (chips, com **"+ nova" inline**) → conta → data (default hoje) → salvar.
  - **Optimistic update** (TanStack Query) com rollback em erro.
  - **Defaults inteligentes:** última categoria/conta **por espaço** (localStorage com chave por `workspaceId`).
  - Campos parcelar/recorrência **ocultos** (Fases 3/2).
- **Lançamentos:** lista agrupada por dia (ícone/cor da categoria, conta, **quem lançou**); filtros período/conta/categoria.
- **Contas:** cards com saldo de cada conta; tap → extrato da conta.
- **Início (dashboard):** **mínimo** — card de **saldo consolidado** + últimos lançamentos. Os 7 widgets são Fase 6.
- **Categorias:** tela de gestão (criar/editar/arquivar, hierarquia) sob **"Mais"**.

### 7.1 Camada de dados & contrato de invalidação
- RSC para render inicial de listas/saldo; TanStack Query para mutações do quick-add (optimistic) + invalidação.
- **Query keys canônicas:** `['accounts', wsId]`, `['transactions', wsId, filtros]`, `['balance', wsId]`, `['categoryTree', wsId, type]`.
- **Após cada mutação:** invalidar as keys afetadas **e** `revalidatePath` das rotas RSC correspondentes:
  - `createTransaction/update/delete`, `createTransfer/update/delete` → `transactions` + `accounts` + `balance`; `revalidatePath('/dashboard','/lancamentos','/contas')`.
  - `createAccount/update/archive` → `accounts` + `balance`; `revalidatePath('/contas','/dashboard')`.
  - `createCategory/update/archive/delete` → `categoryTree` (+ `transactions` se afeta exibição).
- Fonte da verdade: servidor (RSC/action). O cache do TanStack Query é só otimização/optimistic; toda mutação reconcilia com o retorno do servidor.

---

## 8. Blindagem ("tudo agora")

1. **Tipar `ScopedPrismaClient`** — helper de tipo que **omite `workspaceId`** do input requerido de `create`/`createMany`/`createManyAndReturn`/`upsert.create` nos 7 models tenant. Escopo **limitado a essas operações**; critério de pronto = testes de isolamento verdes **sem `as any`** (hoje `tenant.test.ts` usa cast).
2. **Convenção de action** — `defineAction` (zod + resultado estruturado) — §4.1.
3. **Testes de isolamento parametrizados** nos **7 `TENANT_MODELS`** (RLS + injeção da extension) + **teste anti-drift** comparando: `TENANT_MODELS` (`lib/tenant.ts`) × lista da migração RLS × models do schema com coluna `workspaceId`.
4. **Integridade same-tenant** — validação na action + RLS (§5.2). *(Sem FK composto — ver nota de revisão.)*
5. **Teste de concorrência da GUC** — prova que `set_config(..., true)` (transaction-local) **não vaza** entre transações intercaladas numa conexão pooled.
6. **`middleware.ts`** — gate **leve**: checa **presença do cookie de sessão** e redireciona pra `/login` se ausente. **Não** faz lookup de membership no banco (middleware roda no Edge runtime, onde Prisma/sessão-DB não roda) — o `requireWorkspace` completo (DB) **continua** no layout/actions. Defesa em profundidade barata, não substituto.
7. **Cosméticos / PWA-metadata** — `<html lang="pt-BR">`, metadata raiz pt-BR (title/description), `viewport`, `theme-color`, `manifest.json` + ícones. **Service worker / offline fica na Fase 6.**

---

## 9. Estratégia de testes

- **Domínio puro:** `accountBalance` (income/expense/transfer-out/in/opening, conta arquivada), árvore de categorias — sem banco.
- **Action core:** mantém o padrão `*.core.ts` testável.
- **Integração (testcontainers):**
  - `createTransaction` / `createTransfer` refletindo no saldo (consolidado e por conta);
  - `update/delete` de transferência mexendo nas duas pernas; rejeição de single-leg;
  - validação same-tenant (id cross-tenant → rejeitado);
  - `getConsolidatedBalance` retornando **0 rows sem GUC** (prova a rede RLS no caminho raw);
  - isolamento parametrizado nos 7 models + anti-drift;
  - concorrência da GUC;
  - espaço novo nasce com as categorias padrão (seed), idempotente.
- Mantém o harness da Fase 0 (Postgres 16 via Testcontainers, role `app_user` não-superuser, TRUNCATE por teste, `fileParallelism` off).

---

## 10. Riscos & pontos de atenção

- **RSC + TanStack Query:** servidor é a fonte da verdade; cache é otimização. Seguir o contrato de invalidação (§7.1) pra não duplicar verdade.
- **Saldo via SQL cru:** usar `tx.$queryRaw` (mesma conexão/GUC) **com `workspaceId` no `WHERE`** — a RLS é rede, não desculpa.
- **Imposto de transação:** páginas/actions abrem **um** `withWorkspace` por request, não um por query.
- **Tipagem do scoped client (§8.1):** cirurgia de genéricos do Prisma pode crescer; manter escopo nas 4 ops de create e medir sucesso pelos testes sem `as any`.
- **Middleware no Edge:** manter o gate cookie-only; lookup de workspace é responsabilidade do layout/action (Node runtime).
- **Archive de conta conta no saldo:** decisão consciente (§6.1) — reavaliar se/quando surgir "fechar conta com saldo".

---

## 11. Fora de escopo (resumo)

Ver Roadmap + "Itens deferidos" no `README.md`. Nada nesta fase depende de cartão, recorrência, orçamento, caixinha, projeção ou offline.
