# Fase 3 — Cartão de Crédito (design)

> Espaço financeiro multi-tenant, Next.js 15 + Prisma 6 + Postgres 16 (RLS FORCE).
> Esta fase entrega o **cartão completo**: fatura (fechamento/vencimento), parcelamento e
> pagar fatura — mais um **bundle de polish minor** deferido do review da Fase 2.
> Critério de pronto (spec MVP §8): *"comprar parcelado e ver caindo nas faturas certas"*.

## 1. Contexto e decisões travadas

Decisões de produto definidas no brainstorming (2026-06-21):

1. **Escopo:** Cartão completo **+** bundle de polish minor, na mesma fase.
2. **Cartão × projeção:** entrega a **mecânica** (conta, despesa cai na fatura certa, parcelamento, pagar fatura) **+ "próximas faturas" no dashboard**. **NÃO** remodela o gráfico de projeção mensal pra pagamento de fatura.
3. **Entrada de compras:** **tudo no quick-add** (cartão como conta selecionável + "parcelar em N×" inline).
4. **Devido do cartão:** só faturas do **ciclo atual/atrasadas não pagas**. Parcelas de meses futuros **não** contam no devido (aparecem como "próximas faturas") e **não** descontam o disponível na hora da compra.

Decisões técnicas aprovadas:

- **D1:** status da transação de cartão = sempre `CLEARED` (a regra genérica `data>hoje→PENDING` **não** se aplica a cartão).
- **D2:** `payCardInvoice` = **só pagamento integral** no MVP; par `TRANSFER` espelhado (saída do ativo / entrada no cartão) + fatura `PAID`. Pagamento parcial fica deferido.
- **D3:** tap no cartão → **rota dedicada** `/contas/[id]` (faturas aberta/fechadas/pagas + parcelas + botão pagar).
- **D4:** "fluxo do mês" (cashflow) e "gastos por categoria" **continuam incluindo** a despesa de cartão (regime de competência). Só o **consolidado/disponível** segrega o cartão.
- **D5:** `openingBalanceCents` forçado a `0` em conta de cartão.

**Estado do código (recon read-only, 2026-06-21):**

- **Zero migration necessária.** O schema já tem `Account.creditLimitCents/closingDay/dueDay`, `AccountType.CREDIT_CARD`, `CardInvoice` (`id, workspaceId, accountId, month "YYYY-MM", closingDate, dueDate, status OPEN/CLOSED/PAID, @@unique([accountId, month])`) e `Transaction.cardInvoiceId / installmentGroupId / installmentSeq / installmentTotal`.
- **`CardInvoice` já está sob RLS FORCE** (migration `enable_rls`, `TENANT_MODEL_NAMES` em `lib/tenant.ts`, factory `MINIMAL.CardInvoice` no teste de isolamento). Isolamento já coberto.
- **Nenhuma lógica de cartão existe** (sem `lib/domain/cardInvoice.ts`, sem `lib/data/cardInvoices.ts`, sem actions). `createAccountSchema` bloqueia `CREDIT_CARD` de propósito; `AccountFormSheet` usa `Exclude<AccountType,'CREDIT_CARD'>`.
- **Bug latente crítico:** nenhuma query hoje filtra por `AccountType`. Ao liberar `CREDIT_CARD`, despesas de cartão `CLEARED` vazariam para `accountsWithBalance`/consolidado, projeção (deltas PENDING), upcoming, cashflow e donut. A segregação do cartão precisa ser feita em **pontos coordenados**.

## 2. Arquitetura (padrão travado a espelhar)

Quatro camadas, idênticas às Fases 1-2:

```
lib/domain/*        — puro, sem Prisma/db (determinístico, testável isolado)
  ↓ núcleo *With(db, ws) — recebe db JÁ escopado, NÃO abre transação
lib/actions/*       — defineAction(zod → withWorkspace → ActionResult); chama o NÚCLEO
lib/data/*          — 'server-only'; wrapper get*(ws) abre withWorkspace só p/ RSC
  ↓
UI (RSC + client components)
```

Invariantes a respeitar (lições registradas):

- **`$queryRaw` fura a extension de tenant** → todo SQL bruto precisa de `workspaceId` **explícito** no `WHERE` (a RLS cobre, a extension não injeta no raw). Cast `db as unknown as PrismaClient`, nunca `any`.
- **Datas a meio-dia SP** (`noonSP` = 15:00 UTC; `todayInSP()` / `todaySPNoon()`). Roteamento de fatura por `closingDay` e dias pro fechamento/vencimento dependem disso. `lastDayOfMonth` (de `lib/domain/recurrence.ts`) faz o clamp de `closingDay`/`dueDay` 29-31.
- **Gate de qualidade = `npm run build` (ESLint `no-explicit-any` é ERRO) + `tsc`, não só `vitest`.** O esbuild do Vitest stripa tipos sem checar (foi o bug do `createMany({skipDuplicates})` da Fase 2). Toda task de código passa nos dois.
- **`RelaxCreate.createMany`** em `lib/tenant.ts` já aceita `skipDuplicates`; `CardInvoice`/`Transaction` estão em `TENANT_MODELS` → a extension injeta `workspaceId` em `create`/`createMany`/`upsert.create`. Não passar `workspaceId` manualmente.
- **Atomicidade:** parcelar (N tx + N faturas) e pagar fatura (par TRANSFER + status PAID) rodam num **único** `withWorkspace`/action.

## 3. Modelo de fatura & devido (o coração)

### 3.1 Roteamento da compra → fatura

Domínio puro `lib/domain/cardInvoice.ts`:

- `invoiceMonthForPurchase(purchaseDate: Date, closingDay: number): string` → `'YYYY-MM'`.
  Regra: se o dia da compra (em SP) **≤ `closingDay`** → fatura do mês corrente; se **>** → fatura do **mês seguinte**. (Compra depois do fechamento entra na próxima fatura.)
- `closingDateFor(month: string, closingDay: number): Date` → `noonSP` do `min(closingDay, lastDayOfMonth)` daquele mês.
- `dueDateFor(month: string, closingDay: number, dueDay: number): Date` → vencimento; se `dueDay <= closingDay`, vence no **mês seguinte** ao fechamento (clamp via `lastDayOfMonth`).

Tudo determinístico, fuso SP, sem DB. Reusa `noonSP`/`addMonths`/`lastDayOfMonth` de `lib/domain/recurrence.ts` (importar; não duplicar).

### 3.2 Parcelamento

Domínio puro `lib/domain/installment.ts`:

- `splitInstallments(totalCents: number, n: number): number[]` → N valores cuj`Σ === totalCents`; **resto na 1ª parcela** (ex.: 1000 em 3× → [334, 333, 333]).
- A i-ésima parcela (0-based) cai na fatura `addMonths(faturaDaPrimeira, i)`.

### 3.3 Status da transação de cartão (D1)

Despesa de cartão é **sempre `CLEARED`** (ela aconteceu). A distinção devido × futuro é feita no **nível da fatura** (mês × ciclo atual), não no status da transação. Isso evita o comparador `data>hoje` genérico, que é só pra conta líquida.

### 3.4 Cálculo do devido (D4) — segregação do cartão

Mês-ciclo atual do cartão = `invoiceMonthForPurchase(hoje, closingDay)` (a fatura em que uma compra de hoje cairia = fatura "aberta atual").

```
devidoDoCartao = Σ amountCents das despesas em CardInvoices do cartão
                 com month <= mêsCicloAtual  E  status != PAID
proximasFaturas = CardInvoices com month > mêsCicloAtual e status != PAID
```

- **Consolidado** = Σ saldo das contas de **ATIVO** (exclui `CREDIT_CARD`).
- **Disponível** = `consolidado − Σ devidoDoCartao` (parcelas futuras NÃO entram).
- Corrigir em **dois lugares coordenados**: `getConsolidatedBalance` (`lib/data/accounts.ts`) **e** `getBalanceWithForecast`/`consolidadoFrom` (`lib/data/projection.ts`). Senão tela Contas e dashboard divergem.
- **Projeção (curva):** o `findMany` de `PENDING` em `getProjection`/`getBalanceWithForecast` exclui contas `CREDIT_CARD` (`account: { type: { not: 'CREDIT_CARD' } }`). Como a despesa de cartão é `CLEARED` (não PENDING), a curva só seria contaminada via consolidado — já corrigido acima; o filtro PENDING é defesa em profundidade. O **pagamento** da fatura (TRANSFER OUT do ativo) entra na curva naturalmente pela conta de ativo quando lançado.
- **Cashflow / category-spend / donut:** **incluem** a despesa de cartão por competência (data da compra) — comportamento desejado (D4). Pagar fatura é `TRANSFER`, não conta como despesa → sem dupla contagem.

### 3.5 Consistência ao longo do tempo (sanity)

Comprei R$100 no cartão (junho): cashflow/donut de junho +100; consolidado inalterado (cartão fora); disponível −100 (devido). Pago a fatura em julho via TRANSFER do corrente: consolidado −100 (corrente caiu); fatura→PAID → devido −100; disponível líquido inalterado no instante do pagamento (já estava reservado). TRANSFER não vira despesa nova. ✔ consistente.

## 4. Geração/maturação de fatura (on-demand, idempotente)

`lib/cardInvoice/generate.ts` (espelha `lib/recurrence/generate.ts`):

- **Núcleo** `ensureInvoiceForPurchaseWith(db, ws, account, purchaseDate): Promise<string>` (id da fatura).
  Calcula `month`/`closingDate`/`dueDate` via domínio puro, faz `createMany({ data:[...], skipDuplicates:true })` + `findUnique({ where: { accountId_month } })` (idempotente via `@@unique([accountId, month])`). **Não usa `upsert`** — o `RelaxCreate` em `lib/tenant.ts` só relaxa `create`/`createMany`, então o `create` do upsert exigiria `workspaceId` estático e quebraria o `tsc`. NÃO abre transação.
- **Núcleo** `matureInvoicesWith(db, ws): Promise<void>` → `db.cardInvoice.updateMany({ where: { status: 'OPEN', closingDate: { lte: todaySPNoon() } }, data: { status: 'CLOSED' } })`. **Nunca** toca `PAID`.
- **Wrapper** `matureCardInvoices(ws): Promise<void>` = `withWorkspace(ws, db => matureInvoicesWith(db, ws))` (exceção de write fora de defineAction, precedente: `generateDueOccurrences`/seed).
- **Disparo RSC:** `await matureCardInvoices(ctx.workspaceId)` no topo de `dashboard/page.tsx`, `lancamentos/page.tsx` e `contas/page.tsx` (e na nova `/contas/[id]`), ao lado de `generateDueOccurrences`, **antes** dos reads.

Fechamento (`OPEN→CLOSED`) é automático no render; **pagamento (`CLOSED→PAID`) é ação explícita** do usuário (≠ maturação autoPost de recorrência).

## 5. Criar/editar conta de cartão (pré-requisito)

- `lib/validation/accounts.ts`: `createAccountSchema` aceita `CREDIT_CARD`; campos opcionais `creditLimitCents` (`int().nonnegative()`), `closingDay`/`dueDay` (`int().min(1).max(31)`). `superRefine`: se `type === 'CREDIT_CARD'` exige `closingDay` e `dueDay` (issue com `path` no campo certo → cai em `fieldErrors`); senão esses campos devem ficar ausentes. `updateAccountSchema` ganha os 3 campos opcionais (editar limite/fechamento/vencimento do cartão).
- `lib/actions/accounts.ts`: `createAccount` grava os campos de cartão (`?? null` p/ não-cartão) e **força `openingBalanceCents: 0`** quando `CREDIT_CARD` (D5). `updateAccount` passa os campos de cartão quando presentes.
- `components/AccountFormSheet.tsx`: alargar `Exclude<AccountType,'CREDIT_CARD'>` → `AccountType` (linhas dos labels/lista/estado/cast). Campos condicionais quando `type === 'CREDIT_CARD'`: **Limite** (R$, máscara `parseBRLToCents`/`formatCents` como "saldo inicial"), **Dia de fechamento** e **Dia de vencimento** (inteiros 1-31, `inputMode="numeric"`, parse `Number()`). Esconder "saldo inicial" pra cartão. Exibir `fieldErrors['closingDay'|'dueDay'|'creditLimitCents']`.
- `components/AccountCard.tsx`: já tem o label `'Cartão de crédito'`.

## 6. Quick-add: despesa de cartão + parcelamento

- `app/(app)/layout.tsx`: parar de descartar campos — passar `type` (+ `creditLimitCents`/`closingDay`/`dueDay` se úteis) no `.map` de contas pro `QuickAddSheet`.
- `components/QuickAddSheet.tsx`: `AccountOption` ganha `type: AccountType`. Derivar `selectedAccount` e `isCard = selectedAccount?.type === 'CREDIT_CARD' && type === 'EXPENSE'`. Bloco condicional (só `isCard`) "Parcelar em N×" (estado `installments`, default 1). Resetar `installments=1` quando a conta deixa de ser cartão, quando vira receita, e na abertura do sheet. Enviar `installments` no payload da mutation.
- `lib/validation/transactions.ts`: `createTransactionSchema` ganha `installments: z.number().int().min(1).max(36).optional()` (máx. 36×). Type continua `EXPENSE|INCOME` — a distinção cartão é por `account.type` na action.
- `lib/actions/transactions.ts`: `createTransaction` carrega a Account (`findUnique`, escopado pela RLS) após validar posse. **Ramifica:** se `account.type === 'CREDIT_CARD'` e `type === 'EXPENSE'`:
  - calcula split (`splitInstallments(amountCents, installments ?? 1)`);
  - para cada parcela i (0-based): `parcelaDate = addMonths(purchaseDate, i)`, `invoiceId = ensureInvoiceForPurchaseWith(db, ws, accountId, parcelaDate)`. Como `purchaseDate` roteia pra `firstInvoiceMonth`, `addMonths(purchaseDate, i)` roteia consistentemente pra `firstInvoiceMonth + i` (mesmo dia relativo ao `closingDay`).
  - `createMany` de N transações `CLEARED`, `cardInvoiceId`, `installmentGroupId = randomUUID()` (só se N>1), `installmentSeq = i+1`, `installmentTotal = N`, `amountCents = split[i]`, `date = parcelaDate`.
  - **Competência:** `date = parcelaDate` faz a parcela contar em cashflow/categoria **espalhada mês a mês** (≈ mês da fatura), não R$ total no mês da compra — comportamento desejado pra orçamento (Fase 4).
  - Caso contrário, fluxo atual inalterado (conta líquida, status por data).

## 7. Pagar fatura (D2)

- `lib/validation/cardInvoices.ts`: `payCardInvoiceSchema = { invoiceId, fromAccountId }`.
- `lib/actions/cardInvoices.ts`: `payCardInvoice = defineAction(...)`:
  - valida posse da fatura e da conta de origem (ativo); fatura deve estar `OPEN`/`CLOSED` (não `PAID`);
  - total = Σ despesas da fatura;
  - cria **par TRANSFER** espelhado (reusa o núcleo de `lib/actions/transfers.ts`): `OUT` na conta de ativo, `IN` no cartão (pro extrato do cartão mostrar "pagamento"); mesmo `transferGroupId`;
  - `db.cardInvoice.update({ where: { id }, data: { status: 'PAID' } })`;
  - tudo no mesmo `withWorkspace` (atômico).
- **Só pagamento integral** no MVP (parcial deferido).
- **Invariante a confirmar no plano:** `getCashflow` conta só `EXPENSE`/`INCOME` (não `TRANSFER`), então o pagamento da fatura **não** aparece como despesa nova no fluxo do mês (evita dupla contagem com a despesa original de competência). Se hoje `getCashflow` não filtra por `type`, corrigir junto.

## 8. UI — Contas + detalhe do cartão (D3)

- `lib/data/cardInvoices.ts` (novo, `server-only`): núcleo `*With(db,ws)` + wrappers. Reads:
  - derivados por cartão pra tela Contas: `currentInvoiceCents` (devido do ciclo atual), `invoiceDueCents` (devido total), `creditUsedCents`, `daysToClosing`, `daysToDue` (raw SQL com `workspaceId` explícito p/ os SUMs);
  - `getCardInvoices(accountId)` p/ a tela de detalhe (aberta/fechadas/pagas, com total e parcelas).
- `lib/data/accounts.ts`: estender `AccountWithBalance` com campos **opcionais** de cartão (`currentInvoiceCents?`, `invoiceDueCents?`, `creditUsedCents?`, `daysToClosing?`, `daysToDue?`), preenchidos só p/ `CREDIT_CARD`. Manter `accountsWithBalance` (saldo de ativo) **intocado**; compor os derivados de cartão num read separado e juntar no `contas/page.tsx` (`Promise.all`).
- `components/AccountCard.tsx`: quando `CREDIT_CARD`, renderizar **fatura atual + limite usado (barra) + dias pro fechamento/vencimento**, e link pra `/contas/[id]`. Separar visualmente contas de ativo × cartões na tela Contas.
- `app/(app)/contas/[id]/page.tsx` (nova rota RSC): `requireWorkspace` → `matureCardInvoices` → `getCardInvoices(id)`. Lista faturas (status, mês, fechamento, vencimento, total, parcelas em aberto) + botão **"Pagar fatura"** (client component que chama `payCardInvoice`, com seletor da conta de origem).

## 9. Dashboard — próximas faturas

- `lib/data/projection.ts` (ou `cardInvoices.ts`): `getUpcomingInvoices(ws)` → faturas `status != PAID` no horizonte (a vencer), com `dueDate`, nome do cartão, `totalCents`. Filtro temporal no padrão SP (`new Date(todayInSP()+'T12:00:00-03:00')`).
- `app/(app)/dashboard/page.tsx`: adicionar ao `Promise.all` e renderizar **card dedicado "Próximas faturas"** (`components/UpcomingInvoicesCard.tsx`) abaixo de "Próximas contas". Não misturar com o `UpcomingItem` de transações PENDING.

## 10. Bundle de polish (4 itens, já localizados)

1. **Reais ↔ centavos:** adicionar a `lib/money.ts` `reaisToCents(input: string): number` (formato pt-BR: ponto=milhar, vírgula=decimal; parse via inteiros pra evitar `21499` em vez de `21500`) e `centsToReais(cents: number): string` (sem símbolo, ex. `"215,00"`). **NÃO** alterar/renomear `parseBRLToCents` (contrato testado em `test/ui/money.test.ts`, usado em `AccountFormSheet`).
   - `components/ConfirmBanner.tsx`: `defaultValue={centsToReais(it.amountCents)}` e parse `reaisToCents(raw)` (envia centavos a `confirmPending`).
   - `components/RecurringManager.tsx`: placeholder `"Valor (R$)"`/`"0,00"`, parse `reaisToCents(amount)` (envia centavos a `createRecurringRule`).
2. **Prop morta:** remover `workspaceId` da interface `Props` do `ConfirmBanner` e do uso em `lancamentos/page.tsx`.
3. **Guard de `?status=`:** em `lancamentos/page.tsx`, allow-list `{PENDING, CLEARED}` + sentinela `ALL→undefined`; valor inválido cai no default `CLEARED` (bate com `TxFilters`). Sem cast cego.
4. **`aria-label` por-regra:** `RecurringManager` botão excluir → `aria-label={`Excluir ${r.name}`}` (espelha o por-item do `ConfirmBanner`).

## 11. Testes

Domínio puro (sem DB, espelha `test/domain/recurrence.test.ts`):
- `test/domain/cardInvoice.test.ts`: roteamento por `closingDay` (antes/no/depois do fechamento), virada de ano, clamp 31 em mês curto, fuso SP; `closingDateFor`/`dueDateFor`.
- `test/domain/installment.test.ts`: `splitInstallments` (Σ == total, resto na 1ª, N=1).
- `test/domain/cardDue.test.ts`: devido = só ciclo atual/atrasado não pago; PAID não conta; futura não conta no devido mas aparece em upcoming.

Integração contra Postgres real (espelha `test/actions/transactions.test.ts`, mock só de `lib/workspace`):
- `test/actions/cardPurchases.test.ts`: despesa de cartão cria/usa a `CardInvoice` certa (upsert por `@@unique`); parcelar cria N tx ligadas a N faturas com mesmo `installmentGroupId`; cartão de outro tenant → `ok:false`.
- pagar fatura: par TRANSFER (OUT ativo + IN cartão) + fatura `PAID`; conta/fatura cross-tenant rejeitada.
- `test/data/cardInvoices.test.ts` + isolamento estilo `projection-isolation.test.ts` (seed em WS_B, WS_A vê zero) p/ devido/próximas faturas; se `$queryRaw`, `workspaceId` explícito.

Atualizações:
- **Inverter** `test/validation/schemas.test.ts` (hoje afirma "CREDIT_CARD rejeitado") → aceita `CREDIT_CARD` com `closingDay`/`dueDay`/`creditLimit` válidos + casos de borda (faltando dias; dia fora de 1-31).
- `test/ui/quickadd.test.tsx`: conta `CREDIT_CARD` no array, seletor de parcelas só com cartão+despesa, `createTransaction` recebe `installments`.
- Isolamento de `CardInvoice` já coberto por `all-models.test.ts` (não duplicar).

**Cada task de código:** `npm test` **+** `npm run build` **+** `tsc`.

## 12. Fora de escopo (Fase 3)

- Remodelar o gráfico de projeção mensal pra pagamento de fatura.
- Pagamento **parcial** de fatura.
- Estorno/edição de parcela individual; antecipar parcelas.
- Importação automática (Open Finance) — pós-MVP.

## 13. Critério de pronto

- Criar conta de cartão (limite/fechamento/vencimento) pelo form.
- Lançar despesa no cartão pelo quick-add → cai na fatura correta (data × `closingDay`).
- Comprar parcelado (N×) → N parcelas caem nas faturas dos meses certos, soma == total.
- Fatura fecha sozinha (`OPEN→CLOSED`) ao passar o fechamento; "pagar fatura" baixa o devido e marca `PAID`.
- Tela Contas mostra fatura atual + limite + dias; `/contas/[id]` lista faturas e paga.
- Dashboard mostra "Próximas faturas"; consolidado/disponível segregam o cartão corretamente.
- Bundle de polish aplicado (reais, prop morta, guard de status, aria-label).
- Suíte verde + `npm run build` + `tsc` sem erro.
