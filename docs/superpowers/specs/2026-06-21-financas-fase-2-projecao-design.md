# Fase 2 — Projeção (design / spec)

> Spec da **Fase 2** do app de finanças pessoais (ver `especificacao-financas-mvp.md` para o MVP completo).
> Build é **fase por fase**: cada fase é seu próprio ciclo design → plano → implementação.
> Pré-requisito: Fases 0 (Base + Espaços) e 1 (Núcleo) completas e mergeadas no `master`.
> As decisões desta spec foram fechadas em sessão de brainstorming; pontos que estendem/divergem da spec
> mestre estão registrados na seção **12. Mudanças vs. spec mestre**.

---

## 1. Objetivo e escopo

A Fase 2 entrega o **motor de projeção pra frente**: o usuário cadastra recorrências (aluguel, salário, luz),
lança contas futuras avulsas, e passa a ver o **saldo previsto** e um **dashboard** com a foto do futuro.

**Critério de pronto:** cadastrar aluguel/salário/luz como recorrências, ver as ocorrências materializadas,
confirmar uma estimativa ajustando o valor real, lançar uma conta futura avulsa, e ver a projeção mês a mês
(12 meses) no dashboard.

Entregas concretas:

- **Recorrência** (despesa e receita) em **3 tipos** de comportamento: Automática, Fixa-confirmo, Estimativa.
- **Geração materializada** de ocorrências futuras como `Transaction` PENDING, idempotente, on-demand.
- **Transações futuras avulsas**: o quick-add passa a aceitar data futura (→ PENDING).
- **Confirmação / reconciliação**: PENDING vencido vira CLEARED (com ajuste de valor nas estimativas).
- **Saldo previsto** e **projeção 12 meses** (signed-SUM sobre PENDING).
- **Dashboard** com layout dos 7 widgets: **5 reais** + **2 placeholders** (Fase 4).

**Não** entra: cartão/fatura (Fase 3), orçamento orçado-vs-realizado (Fase 4), caixinhas (Fase 5),
service worker/offline (Fase 6). Recorrência **via quick-add** fica deferida (tela dedicada nesta fase).

---

## 2. Decisões travadas (Fase 2)

| Tema | Decisão |
|---|---|
| Representação do futuro | **Materializar** ocorrências futuras como `Transaction` PENDING (Abordagem A). Saldo previsto = signed-SUM, igual à Fase 1 |
| Gatilho de geração | **On-demand** no render dos RSC de Dashboard e Lançamentos; idempotente. Sem cron (complemento futuro) |
| Horizonte | **12 meses** à frente (garante que recorrências YEARLY sempre apareçam) |
| Tipos de recorrência | **3**: Automática (`autoPost`), Fixa-confirmo (PENDING, 1 toque), Estimativa (PENDING, ajusta valor). UI nunca toca `autoPost`/`isEstimate` crus |
| Futuro avulso | Quick-add aceita data futura → PENDING (teto de sanidade ≤ 5 anos) |
| Reconciliação | Editar regra: apaga PENDING e regenera; **CLEARED nunca é tocado** (histórico). Excluir regra: desvincula CLEARED, apaga PENDING, apaga regra |
| Exclusão de ocorrência | Ocorrência **de regra** não é excluível avulsa (ressuscitaria na geração); para/edita pela regra. Futuro **avulso** é excluível |
| Dashboard | 5 widgets reais + 2 placeholders ("disponível na Fase 4"); layout dos 7 já montado |
| Gráficos | **Recharts** entra agora (AreaChart da projeção + donut de gastos) |
| Disponível | `disponível == consolidado` até a Fase 5 (caixinhas) |

---

## 3. Stack e estrutura de pastas

Adições à stack da Fase 1 (sem trocar nada): **Recharts** (gráficos). Versão pinada **exata** (sem caret),
por convenção do projeto. Mantém Next.js 15, React 19, Prisma 6, Auth.js v5, Tailwind v4, TanStack Query,
Vitest 3 + `@testcontainers/postgresql`.

```
lib/
  domain/
    recurrence.ts        # PURO: occurrenceDates(rule, fromExclusive, untilInclusive) -> Date[]
    projection.ts        # PURO: monthlyProjection(consolidadoNow, pendingDeltas, months) -> MonthlyPoint[]
  recurrence/
    generate.ts          # generateDueOccurrencesWith(db, ws, horizon=12) [NÚCLEO, sem I/O setup] +
                         #   generateDueOccurrences(workspaceId, horizon=12) [WRAPPER RSC: abre withWorkspace]
  data/
    projection.ts        # getConsolidatedBalance, getProjection, getUpcoming, getPendingToConfirm (RSC reads)
  actions/
    recurring.ts         # createRecurringRule, updateRecurringRule, deleteRecurringRule, confirmPending
  validation/
    recurring.ts         # schemas zod (kind enum -> deriva autoPost/isEstimate)
app/(app)/
  dashboard/page.tsx     # reconstruído: 7 slots (5 reais + 2 placeholders); chama geração no topo
  lancamentos/page.tsx   # + filtro de status, seção "a confirmar", badge PENDENTE; chama geração no topo
  mais/recorrencias/...  # nova tela: CRUD de regras + próximas ocorrências
components/              # FLAT, como na Fase 1 (BalanceCard.tsx, QuickAddSheet.tsx, TxList.tsx, ...)
  BalanceCard.tsx        # estendido: + previsto fim do mês
  ProjectionChart.tsx    # Recharts AreaChart (12 meses)
  CashflowCard.tsx       # fluxo do mês (receita vs despesa)
  CategoryDonut.tsx      # Recharts donut + ranking
  UpcomingCard.tsx       # próximas contas
  ConfirmBanner.tsx      # "A confirmar (N)" + ConfirmSheet (folha de confirmação)
  RecurringForm.tsx      # 3 tipos (radios) ; RecurringList.tsx ; PlaceholderCard.tsx (widgets 6/7)
```

Padrões herdados da Fase 1 (inquebráveis): `defineAction(schema, (db, ctx, input))` para mutations;
núcleos `*With(db, ws)` chamados de dentro da action no `db` em escopo; `lib/data/*` (`server-only`) abre
`withWorkspace` só para RSC; domínio puro sem I/O; dinheiro em centavos `Int`; datas a meio-dia
`America/Sao_Paulo` (`T12:00:00-03:00`).

---

## 4. Modelo de dados & migration

Mudanças no `schema.prisma` (todas em tabelas tenant, sob a RLS já existente). Uma migration nova
(`fase2_recurrence_fks_idempotency`).

### 4.1 FKs da `RecurringRule` (quita item deferido da Fase 1)
```prisma
model RecurringRule {
  // ... campos atuais ...
  account   Account   @relation(fields: [accountId], references: [id], onDelete: Cascade)
  category  Category? @relation(fields: [categoryId], references: [id])
}
model Account  { /* ... */ recurringRules RecurringRule[] }
model Category { /* ... */ recurringRules RecurringRule[] }
```
Seguro: não há linhas de `RecurringRule` ainda — a migration não tem dado pra violar FK.

### 4.2 Idempotência da geração
```prisma
model Transaction {
  // ...
  @@unique([recurringRuleId, date])     // chave (regra, data-da-ocorrência)
  @@index([workspaceId, status, date])  // consultas de PENDING/projeção
}
```
Postgres trata `NULL` como distinto em `UNIQUE` → lançamentos avulsos (`recurringRuleId = NULL`)
**não colidem** entre si; a constraint só morde ocorrências da mesma regra na mesma data. É o que torna
`generateDueOccurrences` re-executável sem duplicar.

### 4.3 O que NÃO muda
`Transaction` já tem `status` (PENDING/CLEARED), `recurringRuleId`, `date`. **Nenhum** campo novo na
`Transaction`: uma ocorrência de recorrência, um futuro avulso e um "a confirmar" são todos só
`Transaction { status: PENDING }`. Se o valor é ajustável na confirmação, a UI deriva de `rule.isEstimate`
(a ocorrência carrega `recurringRuleId`); avulso sem regra = valor fixo. Sem denormalizar `isEstimate`.

---

## 5. Regras de negócio (o coração)

### 5.1 Os 3 tipos de recorrência
A UI expõe um único `kind`; a action deriva os dois booleanos (a combinação contraditória
`autoPost+isEstimate` nunca é construída):

| `kind` (UI) | `autoPost` | `isEstimate` | Comportamento na data |
|---|---|---|---|
| `AUTOMATICA` | true | false | vira `CLEARED` sozinha quando vence |
| `FIXA_CONFIRMO` | false | false | fica `PENDING` → 1 toque confirma |
| `ESTIMATIVA` | false | true | fica `PENDING` → confirma **e** ajusta o valor real |

### 5.2 Geração de ocorrências — núcleo `generateDueOccurrencesWith(db, ws, horizonMonths=12)`
Segue o padrão da Fase 1 (núcleo `*With(db, ws)` que recebe o `db` escopado, igual a
`seedDefaultCategories(db, ws)`). Dois chamadores:
- **Wrapper RSC** `generateDueOccurrences(workspaceId, horizon)` = `withWorkspace(wsId, (db) =>
  generateDueOccurrencesWith(db, wsId, horizon))` — usado no on-demand do Dashboard/Lançamentos. É o
  **único** caminho que abre `withWorkspace` fora de `defineAction` (precedente: o seed).
- **Actions** (`createRecurringRule`/`updateRecurringRule`) já têm `db` em escopo (via `defineAction`) e
  chamam o **núcleo direto** — sem `withWorkspace` aninhado.

O núcleo:
1. Para cada regra ativa, materializa ocorrências de `startDate`→`hoje+12 meses` (respeitando `endDate`)
   via `createMany({ skipDuplicates: true })`, apoiado na `@@unique([recurringRuleId, date])`.
2. `status` na criação: `autoPost && date<=hoje` → `CLEARED`; senão `PENDING`.
3. **Maturação:** ocorrências `autoPost` que já eram `PENDING` e cuja data chegou (`date<=hoje`) viram
   `CLEARED`. Fixa-confirmo e Estimativa **permanecem PENDING** até confirmação.

`occurrenceDates(rule, fromExclusive, untilInclusive)` (domínio puro):
- **WEEKLY** — a cada 7 dias a partir de `startDate`.
- **MONTHLY** — `dayOfMonth` por mês, **clamp pro último dia** em mês curto (31 → 28/29 fev; 30 → idem). Sem pular mês.
- **YEARLY** — mesmo dia/mês todo ano.
- Datas a **meio-dia `America/Sao_Paulo`**.

### 5.3 Saldo previsto & projeção
- `consolidado` = signed-SUM de **CLEARED** (idêntico à Fase 1: `+INCOME`, `−EXPENSE`, lado da `TRANSFER`).
- `previstoFimMes` = `consolidado + Σ(PENDING com sinal até o fim do mês)`.
- `monthlyProjection(consolidadoNow, pendingDeltas, months)` (puro) → saldo acumulado mês a mês para 12 meses.
- `disponível == consolidado` (caixinhas só na Fase 5).

### 5.4 Confirmação / reconciliação
- `confirmPending(id, finalAmountCents?)`: acha a `Transaction` PENDING, vira `CLEARED`; se `finalAmountCents`
  vier (estimativa), ajusta o valor (deve ser > 0).
- **Editar regra** (`updateRecurringRule`): apaga as ocorrências **PENDING** dessa regra (não realizadas,
  qualquer data) e regenera com os novos parâmetros. **CLEARED nunca é tocado** (histórico realizado).
  Regra de ouro: *PENDING = não realizado, pode regenerar; CLEARED = histórico, imutável.*
- **Excluir regra** (`deleteRecurringRule`): nas CLEARED faz `recurringRuleId = null` (desvincula, mantém o
  lançamento); apaga as PENDING; apaga a regra. (Não há "apagar tudo incluindo histórico" — destrutivo demais.)
- **Guarda contra ressurreição:** como a geração é idempotente por `(recurringRuleId, date)`, apagar uma
  ocorrência PENDING de regra avulsamente a traria de volta no próximo load. Então ocorrência **de regra**
  não tem ação "excluir" na lista (para/edita pela regra; oferece *confirmar* / *editar valor*). Futuro
  **avulso** (sem regra) é excluível normalmente. Editar valor de ocorrência futura individual sobrevive à
  regeneração (`skipDuplicates` não sobrescreve o existente).

### 5.5 Futuro avulso no quick-add
- `createTransaction` define status por data: `date > hoje (SP)` → `PENDING`; senão `CLEARED` (em vez do
  `"CLEARED"` cravado da Fase 1).
- Validação passa a **permitir data futura** com teto de sanidade (≤ 5 anos) para barrar typo.

---

## 6. Contratos (actions & data)

```ts
// lib/actions/recurring.ts  (defineAction)
createRecurringRule(input): RecurringRule          // + gera ocorrências na mesma transação
updateRecurringRule(id, patch): RecurringRule       // reconcilia (apaga PENDING, regenera)
deleteRecurringRule(id): { id }                     // desvincula CLEARED, apaga PENDING, apaga regra
confirmPending(id, finalAmountCents?): Transaction   // PENDING -> CLEARED (+ ajuste de valor)

// lib/actions/transactions.ts  (alterado)
createTransaction(input)   // status por data: futuro -> PENDING

// lib/data/projection.ts  (RSC reads, withWorkspace)
getConsolidatedBalance(workspaceId): { consolidado, previstoFimMes }
getProjection(workspaceId, months=12): MonthlyPoint[]
getUpcoming(workspaceId, days=30): UpcomingItem[]     // PENDING futuras a vencer nos próximos N dias
getPendingToConfirm(workspaceId): Transaction[]       // PENDING com date<=hoje

// lib/recurrence/generate.ts
generateDueOccurrencesWith(db, ws, horizonMonths=12): void   // NÚCLEO — recebe db escopado (Fase 1 pattern)
generateDueOccurrences(workspaceId, horizonMonths=12): void  // WRAPPER RSC — abre withWorkspace e chama o núcleo
```

`input` de `createRecurringRule`: `{ name, accountId, categoryId?, type: 'EXPENSE'|'INCOME', amountCents,
kind: 'AUTOMATICA'|'FIXA_CONFIRMO'|'ESTIMATIVA', frequency, dayOfMonth?, startDate, endDate? }`.

---

## 7. UI / UX

### 7.1 Dashboard — layout dos 7 slots (mobile-first)
```
┌─────────────────────────────┐
│ ⚠ A confirmar (N)           │  banner fixo (só se houver PENDING vencido) → folha de confirmação
├─────────────────────────────┤
│ ① Saldo (gradiente azul)    │  BalanceCard: consolidado + previsto fim do mês + disponível
├─────────────────────────────┤
│ ② Projeção (área, 12 meses) │  Recharts AreaChart — getProjection
├─────────────────────────────┤
│ ③ Fluxo do mês              │  receita vs despesa + % (CLEARED do mês)
├─────────────────────────────┤
│ ④ Gastos por categoria      │  Recharts donut + ranking (EXPENSE CLEARED/mês)
├─────────────────────────────┤
│ ⑤ Próximas contas (N dias)  │  getUpcoming — PENDING futuras a vencer
├─────────────────────────────┤
│ ⑥ Orçado vs realizado  ⌛    │  placeholder cinza "disponível na Fase 4"
│ ⑦ Categoria no tempo   ⌛    │  placeholder cinza "disponível na Fase 4"
└─────────────────────────────┘
```
Eixo X da projeção: 12 rótulos curtos (`jun jul ago…`); no mobile, mês de 2 em 2 ou leve scroll horizontal
(detalhe de apresentação, não muda o motor).

### 7.2 Recorrências — `/mais/recorrencias` (no menu "Mais")
- Lista: nome, valor, frequência, **badge do tipo**, conta, categoria, **próxima ocorrência**.
  Vazio → "Nenhuma recorrência ainda."
- "+ Nova recorrência" → folha: **tipo** (3 radios), Despesa/Receita, nome, valor, conta, categoria,
  frequência, dia do mês, início, fim (opcional).
- Ações por regra: editar (reconcilia) / excluir (preserva histórico).

### 7.3 Confirmação
- Surge em 2 lugares: banner "A confirmar (N)" no Dashboard **e** seção fixada no topo de Lançamentos.
- Tap → folha: **Estimativa** = campo de valor pré-preenchido **editável**; **Fixa-confirmo** = valor +
  botão "Confirmar" (1 toque).

### 7.4 Lançamentos
- Badge **PENDENTE** nas linhas; filtro de **status** (Todos / Pendentes / Confirmados) somado aos atuais.
- Default mostra **realizados (CLEARED)** + seção "A confirmar" fixada; o filtro "Pendentes" revela as futuras.

### 7.5 Quick-add
- Remove o bloqueio de data futura; ao escolher data à frente, dica sutil *"Agendado — entra como pendente"*.
- **Criar recorrência NÃO entra no quick-add** (tela dedicada) — mantém o alvo <5s.

---

## 8. Erros & edge cases
- **`dayOfMonth` em mês curto** → clamp pro último dia.
- **Fuso** → ocorrências a meio-dia SP; "vencido"/"futuro" comparam contra `hoje` em SP (não UTC).
- **Idempotência sob concorrência** → `@@unique([recurringRuleId, date])` + `skipDuplicates`.
- **`endDate`** → geração para em `endDate`; sem `endDate` = limitada pelo horizonte de 12 meses.
- **Erros** seguem `ActionResult` da Fase 1 (zod por campo); confirmar estimativa com valor ≤ 0 →
  "Informe um valor maior que zero."
- **`aria-live`** nos banners de erro **e** no novo banner "A confirmar" (quita item deferido da Fase 1).

---

## 9. Testes (Vitest + `@testcontainers/postgresql`, manter suíte verde)
- **Domínio puro:** `occurrenceDates` (WEEKLY/MONTHLY/YEARLY, clamp, start/end, horizonte) e
  `monthlyProjection` — rápidos, sem banco.
- **Geração:** idempotência (rodar 2× = mesmas linhas); maturação `autoPost` (PENDING→CLEARED ao vencer);
  Fixa-confirmo/Estimativa permanecem PENDING.
- **Reconciliação:** update apaga PENDING e regenera; CLEARED sobrevive; delete desvincula CLEARED e remove regra.
- **Confirmação:** `confirmPending` com/sem ajuste de valor; rejeita valor ≤ 0.
- **Futuro avulso:** `createTransaction` com data futura → PENDING; data ≤ hoje → CLEARED.
- **Isolamento multi-tenant:** `RecurringRule` com as novas FKs continua isolada; e **`generateDueOccurrences`
  (que abre o próprio `withWorkspace` fora de `defineAction`) não vaza entre espaços** — teste dedicado.
- `npm run build` limpo (ESLint `no-explicit-any` como ERRO; `ScopedPrismaClient` tipado, zero `as any`).

---

## 10. Dívida da Fase 1 quitada nesta fase
Só o que esta fase encosta (o resto continua deferido):
- `groupByDay` agrupa por dia **SP** (não UTC) — tocamos pesado nas listas.
- Dashboard com `take` real (hoje busca tudo e fatia em JS) — reconstruímos o dashboard.
- `updateTransaction` engole `description` null (mesmo bug do `parentId`) — tocamos a action ao adicionar status.
- `Suspense` em volta do `useSearchParams` em Lançamentos — mexemos nos filtros.

**Permanece deferido:** `prompt()` da "+ nova" categoria; validação de ciclo/tipo de pai em categorias;
seed bootstrap silencioso; `updateCategory` parentId→raiz.

---

## 11. Ordem de implementação sugerida (para o plano)
1. Migration (FKs + unique + índice) e regenerar Prisma Client.
2. Domínio puro (`recurrence.ts`, `projection.ts`) + testes (TDD).
3. `generate.ts` (geração/maturação) + testes de idempotência/isolamento.
4. Validação + actions de recorrência + `confirmPending` + alteração de `createTransaction` + testes.
5. `lib/data/projection.ts` (leituras) + correção `groupByDay` SP.
6. UI: tela Recorrências (CRUD) → confirmação → Lançamentos (status) → quick-add (futuro).
7. Dashboard reconstruído (Recharts: 5 widgets + 2 placeholders).
8. Build limpo, suíte verde, smoke manual.

---

## 12. Mudanças vs. spec mestre
- **Horizonte de projeção: 12 meses** (a mestre sugere 6). Motivo: recorrências YEARLY sempre visíveis.
- **3 tipos de recorrência** explícitos (Automática / Fixa-confirmo / Estimativa) derivando `autoPost`/
  `isEstimate` — a mestre expõe os booleanos crus.
- **Dashboard parcial agora** (5 widgets reais + 2 placeholders) — a mestre coloca o dashboard completo na
  Fase 6; antecipamos o que os dados já permitem, sem duplicar trabalho da Fase 4 (orçamento).
- **Recorrência via quick-add deferida** (a mestre lista como "opcional" no quick-add).
- **Sem cron** nesta fase (geração on-demand); a mestre cita cron como complemento — fica para depois.
</content>
</invoke>
