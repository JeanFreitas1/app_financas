# Especificação — App de Finanças Pessoais (MVP)

Aplicação multiusuário com **espaços financeiros isolados** (ex: Pessoal × Empresa),
foco em **registro rápido**, **projeção pra frente** e **orçado vs realizado por categoria**.
Mobile-first, PWA, Next.js + Postgres.

---

## 1. Decisões travadas

| Tema | Decisão |
|---|---|
| Filosofia | Tracking + projeção + orçamento por categoria (sem envelope/zero-based) |
| Auth | Google apenas (Auth.js) |
| **Espaços (workspaces)** | **Isolamento total** entre espaços (ex: Pessoal, Empresa). Contas, saldo, projeção, categorias, caixinhas — tudo por espaço, **nunca** compartilhado nem somado entre espaços. Um usuário participa de vários e **alterna** entre eles |
| Multiusuário | Compartilhamento é **por espaço**: convida-se membros pra um espaço específico. Cada transação guarda quem lançou |
| Contas | Múltiplas (corrente, poupança, dinheiro, cartão) + transferências + **saldo consolidado único por espaço** |
| Cartão | Completo no MVP: fatura (fechamento + vencimento) + parcelamento |
| Recorrência | Despesa **e** receita, com valor estimado + confirmação (reconciliação) |
| Caixinhas | Custos verdadeiros / sinking funds (reserva virtual) — no MVP |
| Metas de economia | **Fora** do MVP (caixinhas cobrem o essencial) |
| Locale | pt-BR, BRL, timezone `America/Sao_Paulo` |
| Dinheiro | Sempre **inteiro em centavos** (`Int`). Nunca float |

> Por design, **não existe** consolidação somando espaços (ex: Pessoal + Empresa juntos).
> O isolamento é o requisito; cada espaço é um mundo financeiro fechado.

---

## 2. Stack

- **Next.js 15** (App Router, Server Components, **Server Actions** pras mutations)
- **TanStack Query** no cliente só onde precisa de optimistic update (quick-add, listas)
- **Auth.js (NextAuth)** com Google provider + **Prisma adapter**
- **Prisma + PostgreSQL**
- **PWA com Serwist** (sucessor do next-pwa; o next-pwa tá abandonado)
- **Tailwind CSS** — seletor de espaço no topo, bottom tab bar, FAB de lançamento, bottom sheets
- **Recharts** pros gráficos
- Datas: tudo normalizado em `America/Sao_Paulo` na geração de recorrência/fatura

> ⚠️ **Colisão de nomes:** Auth.js usa um model `Account` pra OAuth. Aqui `Account` é a
> **conta financeira** (core do domínio), então renomeei o do OAuth pra `OAuthAccount`
> e configurei o mapeamento no `PrismaAdapter`.

---

## 3. Modelo de dados (Prisma)

```prisma
// ============ AUTH (Auth.js) ============
model User {
  id            String         @id @default(cuid())
  name          String?
  email         String         @unique
  image         String?
  emailVerified DateTime?
  oauthAccounts OAuthAccount[]
  sessions      Session[]
  memberships   Membership[]          // pode pertencer a VÁRIOS espaços
  createdTx     Transaction[]  @relation("CreatedBy")
  createdAt     DateTime       @default(now())
}
// OAuthAccount, Session, VerificationToken = modelos padrão do Auth.js (omitidos)

// ============ WORKSPACE (espaço financeiro isolado) ============
model Workspace {
  id             String          @id @default(cuid())
  name           String
  kind           WorkspaceKind   @default(PERSONAL)  // só rótulo/ícone no seletor
  memberships    Membership[]
  accounts       Account[]
  categories     Category[]
  transactions   Transaction[]
  recurringRules RecurringRule[]
  sinkingFunds   SinkingFund[]
  invites        Invite[]
  createdAt      DateTime        @default(now())
}
enum WorkspaceKind { PERSONAL BUSINESS OTHER }

model Membership {
  id          String    @id @default(cuid())
  workspaceId String
  userId      String
  role        Role      @default(MEMBER)
  workspace   Workspace  @relation(fields: [workspaceId], references: [id])
  user        User       @relation(fields: [userId], references: [id])
  createdAt   DateTime  @default(now())
  @@unique([workspaceId, userId])      // 1 membership por (espaço, usuário)
  @@index([userId])
}
enum Role { OWNER MEMBER }

model Invite {
  id          String       @id @default(cuid())
  workspaceId String
  email       String
  token       String       @unique
  status      InviteStatus @default(PENDING)
  workspace   Workspace     @relation(fields: [workspaceId], references: [id])
  createdAt   DateTime     @default(now())
}
enum InviteStatus { PENDING ACCEPTED REVOKED }

// ============ CONTAS ============
model Account {
  id                  String        @id @default(cuid())
  workspaceId         String
  name                String
  type                AccountType
  openingBalanceCents Int           @default(0)   // âncora com o saldo real do dia 0
  archived            Boolean       @default(false)
  // só cartão de crédito:
  creditLimitCents    Int?
  closingDay          Int?          // dia de fechamento da fatura (1-31)
  dueDay              Int?          // dia de vencimento (1-31)
  workspace           Workspace      @relation(fields: [workspaceId], references: [id])
  transactions        Transaction[]
  invoices            CardInvoice[]
  @@index([workspaceId])
}
enum AccountType { CHECKING SAVINGS CASH CREDIT_CARD }

// ============ CATEGORIAS ============
model Category {
  id                 String           @id @default(cuid())
  workspaceId        String
  name               String
  type               TxType           // EXPENSE | INCOME
  parentId           String?
  parent             Category?        @relation("Sub", fields: [parentId], references: [id])
  children           Category[]       @relation("Sub")
  icon               String?
  color              String?
  monthlyBudgetCents Int?             // orçamento padrão mensal (null = sem orçamento)
  archived           Boolean          @default(false)
  workspace          Workspace         @relation(fields: [workspaceId], references: [id])
  transactions       Transaction[]
  budgetOverrides    BudgetOverride[]
  @@index([workspaceId])
}

model BudgetOverride {            // orçamento específico de um mês (sobrescreve o padrão)
  id          String   @id @default(cuid())
  categoryId  String
  month       String   // "2026-07"
  amountCents Int
  category    Category @relation(fields: [categoryId], references: [id])
  @@unique([categoryId, month])
}

// ============ TRANSAÇÕES ============
model Transaction {
  id                 String         @id @default(cuid())
  workspaceId        String
  accountId          String
  categoryId         String?
  type               TxType
  amountCents        Int            // sempre positivo; o sinal vem do type
  date               DateTime       // quando "cai" / competência
  description        String?
  status             TxStatus       @default(CLEARED)
  recurringRuleId    String?        // veio de uma recorrência
  installmentGroupId String?        // agrupa as N parcelas de uma compra
  installmentSeq     Int?           // 3
  installmentTotal   Int?           // de 12
  cardInvoiceId      String?        // fatura à qual pertence (cartão)
  transferGroupId    String?        // par espelhado de transferência
  createdByUserId    String?
  createdBy          User?          @relation("CreatedBy", fields: [createdByUserId], references: [id])
  account            Account         @relation(fields: [accountId], references: [id])
  category           Category?       @relation(fields: [categoryId], references: [id])
  cardInvoice        CardInvoice?    @relation(fields: [cardInvoiceId], references: [id])
  recurringRule      RecurringRule?  @relation(fields: [recurringRuleId], references: [id])
  workspace          Workspace        @relation(fields: [workspaceId], references: [id])
  createdAt          DateTime        @default(now())
  @@index([workspaceId, date])
  @@index([accountId, status])
}
enum TxType   { EXPENSE INCOME TRANSFER }
enum TxStatus { PENDING CLEARED }   // PENDING = futura/agendada/estimativa não confirmada

// ============ FATURA DE CARTÃO ============
model CardInvoice {
  id           String        @id @default(cuid())
  accountId    String        // o cartão
  month        String        // "2026-07" (competência)
  closingDate  DateTime
  dueDate      DateTime
  status       InvoiceStatus @default(OPEN)
  account      Account        @relation(fields: [accountId], references: [id])
  transactions Transaction[]
  @@unique([accountId, month])
}
enum InvoiceStatus { OPEN CLOSED PAID }

// ============ RECORRÊNCIA (despesa e receita) ============
model RecurringRule {
  id           String        @id @default(cuid())
  workspaceId  String
  accountId    String
  categoryId   String?
  type         TxType
  name         String
  amountCents  Int
  isEstimate   Boolean       @default(false) // true = luz/variável → pede confirmação
  frequency    Frequency
  dayOfMonth   Int?          // pra MONTHLY/YEARLY
  startDate    DateTime
  endDate      DateTime?
  autoPost     Boolean       @default(true)  // gera CLEARED (se data<=hoje) ou PENDING
  workspace    Workspace      @relation(fields: [workspaceId], references: [id])
  transactions Transaction[]
  @@index([workspaceId])
}
enum Frequency { WEEKLY MONTHLY YEARLY }

// ============ CAIXINHAS (custos verdadeiros) ============
model SinkingFund {
  id                       String    @id @default(cuid())
  workspaceId              String
  name                     String
  targetCents              Int
  currentCents             Int       @default(0)
  monthlyContributionCents Int
  dueDate                  DateTime?
  workspace                Workspace  @relation(fields: [workspaceId], references: [id])
  @@index([workspaceId])
}
```

---

## 4. Regras de negócio (o coração — implementar com cuidado)

### 4.0 Isolamento por espaço (workspace) — CRÍTICO
- Todo dado financeiro pertence a um **Workspace**. Saldo, projeção, contas, categorias, caixinhas e recorrências são **sempre** filtrados pelo espaço ativo. Nada é somado nem cruzado entre espaços.
- Um usuário pode pertencer a vários espaços (ex: "Pessoal", "Empresa") e **alterna** entre eles. O compartilhamento é **por espaço**: convidar a esposa pro "Pessoal" não dá acesso ao "Empresa".
- **Espaço ativo** resolvido de um cookie (`active_workspace`), mas **sempre validado** no servidor contra as `Membership` do usuário. Nunca confiar no cookie sem checar membership.
- Helper `getActiveWorkspace(userId)` usado por **toda** query e Server Action. Toda action verifica: **(a)** o usuário é membro do espaço; **(b)** o recurso (conta/transação/categoria/etc.) pertence àquele espaço. Essa é a fronteira de segurança multi-tenant — se vazar, mistura Pessoal com Empresa.

### 4.1 Saldo de uma conta
- **Conta de ativo** (corrente/poupança/dinheiro): `openingBalanceCents + Σ(transações CLEARED)`, somando `+INCOME`, `−EXPENSE` e o lado correto da `TRANSFER`.
- **Cartão**: o "saldo" é o **valor devido** = soma das transações em faturas `OPEN` + `CLOSED` (não `PAID`).

### 4.2 Saldo consolidado único (por espaço)
```
saldoConsolidado = Σ(saldo das contas de ATIVO)  −  Σ(devido nos cartões)
disponivel       = saldoConsolidado − Σ(caixinhas.currentCents)
```
- O dashboard mostra **saldoConsolidado** (atual) e **disponível** (já descontando o que tá reservado em caixinhas). Sempre escopado ao espaço ativo.

### 4.3 Saldo previsto (fim do mês / próximos N meses)
```
previsto(data) = saldoConsolidado
               + Σ(transações PENDING/futuras até `data`, com sinal)
               + Σ(ocorrências geradas pelas recorrências até `data`)
               − Σ(pagamentos de fatura projetados até `data`)
```
- É o motor do gráfico de projeção. Calcular o saldo acumulado mês a mês.

### 4.4 Recorrência (geração de ocorrências)
- Uma função `generateOccurrences(untilDate)` **materializa** as próximas ocorrências (ex: 6 meses à frente) como `Transaction`:
  - se `autoPost && date <= hoje` → `CLEARED`
  - senão → `PENDING`
- **Idempotente** por `(recurringRuleId, date)` — rodar de novo não duplica.
- `isEstimate = true` (luz, água): gera `PENDING`; quando a conta real chega, o usuário **confirma e ajusta o valor** (`confirmPending`), e aí vira `CLEARED`. Essa conciliação é o que mantém a projeção honesta.

### 4.5 Cartão de crédito + fatura
- Ao lançar **despesa num cartão**, decidir a fatura pela data vs `closingDay`:
  - `date <= fechamento do mês` → fatura do mês corrente
  - `date > fechamento` → fatura do mês seguinte
  - Cria a `CardInvoice` (`OPEN`) se não existir, com `closingDate`/`dueDate` calculados.
- **Parcelamento**: compra de R$1.200 em 12x →
  - cria 12 `Transaction` de R$100, uma por fatura subsequente, mesmo `installmentGroupId`, `installmentSeq` 1..12, `installmentTotal` 12.
  - cada parcela entra na projeção no mês da fatura correspondente.
- **Pagar fatura** (`payInvoice`): cria uma `TRANSFER` do cartão → conta de ativo escolhida (baixa o devido) e marca a fatura como `PAID`.

### 4.6 Orçado vs realizado por categoria (forward + realizado)
- **Orçado do mês M pra categoria C** = `BudgetOverride(C, M)` se existir, senão `C.monthlyBudgetCents`.
- **Realizado** = `Σ(Transaction CLEARED, type EXPENSE, categoria C, no mês M)`.
- **Visão temporal** (ex: "comida nos próximos meses"): meses passados/atual mostram orçado **e** realizado; meses futuros mostram o **orçado como projeção** (realizado preenche conforme acontece).
- Rollup por categoria-pai: soma das filhas.

### 4.7 Caixinhas (custos verdadeiros)
- Reserva **virtual**: a `monthlyContributionCents` incrementa `currentCents` todo mês (via recorrência interna ou job).
- Não move dinheiro de conta — só reduz o **disponível**.
- Quando o gasto-alvo acontece (IPVA), o usuário **resgata** (`withdrawSinkingFund`): reduz `currentCents` e o gasto é lançado normalmente como `EXPENSE`.

---

## 5. Server Actions (contratos principais)

> Todas as actions abaixo (exceto as de workspace/auth) operam no **espaço ativo** e
> verificam membership + posse do recurso antes de qualquer escrita/leitura.

```ts
// Espaços (workspaces)
createWorkspace(name, kind): Workspace       // 1º login cria "Pessoal" automaticamente
listWorkspaces(): WorkspaceSummary[]          // espaços que o usuário participa
switchWorkspace(workspaceId): void            // seta cookie active_workspace (valida membership)
renameWorkspace(id, name): void
leaveWorkspace(id): void
inviteToWorkspace(workspaceId, email): Invite
acceptInvite(token): Membership
listMembers(): Member[]                       // do espaço ativo

// Contas
createAccount(input): Account                 // type, openingBalance, campos de cartão
updateAccount(id, patch): Account
archiveAccount(id): void
listAccounts(): AccountWithBalance[]           // já com saldo calculado

// Categorias / orçamento
createCategory(input): Category                // name, type, parentId?, icon, color, monthlyBudget?
updateCategory(id, patch): Category
setCategoryBudget(categoryId, month | null, amountCents): void   // null = padrão
listCategoryTree(type): CategoryNode[]

// Transações
createTransaction(input): Transaction          // status default por data (futura → PENDING)
updateTransaction(id, patch): Transaction
deleteTransaction(id): void
confirmPending(id, finalAmountCents?): Transaction   // reconcilia estimativa
createTransfer(fromId, toId, amountCents, date): Transaction[]   // par espelhado
listTransactions(filters): Transaction[]       // por conta, categoria, período, status

// Cartão / parcelas
createInstallmentPurchase(cardId, totalCents, n, firstDate, categoryId): Transaction[]
getInvoice(cardId, month): InvoiceWithItems
payInvoice(invoiceId, fromAccountId): void

// Recorrência
createRecurringRule(input): RecurringRule
updateRecurringRule(id, patch): RecurringRule
deleteRecurringRule(id, scope): void           // scope: só futuras | tudo
generateOccurrences(untilDate): void           // idempotente

// Caixinhas
createSinkingFund(input): SinkingFund
contributeSinkingFund(id, amountCents): void
withdrawSinkingFund(id, amountCents): void

// Dashboard / relatórios (sempre do espaço ativo)
getConsolidatedBalance(asOf?): { consolidado, disponivel }
getProjection(months): MonthlyPoint[]          // saldo previsto mês a mês
getCategorySpend(month): CategoryRow[]          // orçado vs realizado
getCategoryTrend(categoryId, months): MonthlyPoint[]   // orçado+realizado no tempo
getCashflow(month): { receita, despesa, saldo }
getUpcoming(days): UpcomingItem[]               // recorrências + faturas a vencer
```

---

## 6. Telas / UX

- **Topo**: seletor de espaço (dropdown estilo Slack/Notion) — troca o espaço ativo e recarrega tudo; ícone/cor por `kind`.
- **Navegação**: bottom tab bar com 5 itens — `Início` · `Lançamentos` · `(+)` FAB central · `Contas` · `Mais`.

### Onboarding
- 1º login com Google → cria espaço **"Pessoal"** automaticamente. Depois o usuário pode criar **"Empresa"** (ou outro) e/ou aceitar convites pra espaços de terceiros.

### Quick-add (a tela mais importante — atrito mata o app)
- FAB central abre **bottom sheet**.
- Fluxo: **teclado numérico primeiro** (valor) → tipo (despesa/receita/transferência) → categoria → conta → data (default hoje) → opcional: parcelar / recorrência.
- Defaults inteligentes: lembra última categoria e conta usadas (por espaço). Meta: lançar em < 5s.
- Optimistic update: aparece na lista na hora, sincroniza em background.

### Lançamentos
- Lista por data (agrupada por dia), com ícone/cor da categoria, conta, **quem lançou**.
- Filtros: período, conta, categoria, status (pendente/confirmado).
- Pendentes destacados ("3 a confirmar") → tap confirma/ajusta valor.

### Contas
- Cards com saldo de cada conta. Cartões mostram **fatura atual** (valor + dias pro fechamento/vencimento) e limite usado.
- Tap na conta → extrato. Tap no cartão → faturas (aberta, fechadas, pagas) + parcelas em aberto.
- Botão "pagar fatura".

### Mais
- **Espaços** (criar, renomear, sair, membros por espaço, convidar por e-mail).
- Categorias (CRUD, hierarquia, ícone/cor, orçamento).
- Orçamento (orçado vs realizado por categoria, seletor de mês, projeção futura, drill-down pai→filha).
- Recorrências (regras + próximas ocorrências geradas).
- Caixinhas (lista + barra de progresso `current/target` + contribuir/resgatar).
- Perfil.

### PWA
- `manifest.json` + ícones, instalável (Add to Home Screen).
- Service worker (Serwist): shell offline + cache das listas. Lançamento offline com fila de sync (pode ser refinamento pós-fase 6).

---

## 7. Dashboard (widgets) — sempre do espaço ativo

1. **Saldo consolidado** (grande): atual + previsto fim do mês. Sublinha "disponível" (− caixinhas).
2. **Projeção** (área, 6 meses): saldo previsto mês a mês.
3. **Fluxo do mês**: receita vs despesa + % consumido.
4. **Gastos por categoria** (donut + ranking): tap drilla na categoria.
5. **Orçado vs realizado**: barras por categoria, alerta visual quando estoura (ex: "Diversão 92%").
6. **Categoria no tempo**: linha orçado vs realizado dos últimos 3 + próximos 3 meses (o "comida pra frente").
7. **Próximas contas/faturas**: recorrências e faturas a vencer nos próximos N dias.

---

## 8. Faseamento (ordem de build — cada fase entrega valor)

| Fase | Entrega | Critério de pronto |
|---|---|---|
| **0 — Base + Espaços** | Setup Next.js + Prisma + Postgres, Auth Google, **Workspaces (criar/alternar/convite) + isolamento por espaço** (cookie + validação de membership server-side), schema | Logar, criar "Pessoal" e "Empresa", alternar entre eles e confirmar que os dados **não se misturam**; convidar alguém pra um espaço específico |
| **1 — Núcleo** | Contas (ativo) + categorias + lançamento manual + extrato + **saldo consolidado** | Lançar despesa/receita, transferir, ver saldo certo (escopado ao espaço) |
| **2 — Projeção** | Recorrência (despesa+receita) + estimativa/confirmação + transações futuras/PENDING + saldo previsto | Cadastrar aluguel/salário/luz e ver projeção pra frente |
| **3 — Cartão** | Cartão completo: fatura (fechamento/vencimento) + parcelamento + pagar fatura | Comprar parcelado e ver caindo nas faturas certas |
| **4 — Orçamento** | Orçamento por categoria (orçado vs realizado + projeção temporal) | Definir teto de "comida" e acompanhar mês a mês |
| **5 — Caixinhas** | Sinking funds (reserva virtual, contribuir/resgatar, disponível ajustado) | Criar caixinha de IPVA e ver disponível descontar |
| **6 — Dashboard + PWA** | Todos os widgets + manifest/SW + polish mobile + offline básico | Instalável, dashboard completo, sensação nativa |

---

## 9. Pontos de atenção e decisões pós-MVP

- **Isolamento é a regra de ouro**: o maior risco do app é vazar dado entre espaços. Toda query/action escopa por `workspaceId` do espaço ativo **e** valida membership no servidor. Cobrir isso com testes desde a Fase 0.
- **Membership é por espaço**: o mesmo usuário pode estar em "Pessoal" e não em "Empresa". Papéis (`OWNER`/`MEMBER`) já no schema pra restringir depois (ex: só owner convida/arquiva).
- **Sem consolidação entre espaços** (por design). Se um dia quiser "visão geral somando tudo", é feature nova e opcional — não faz parte do escopo atual.
- **Auth.js + Prisma**: configurar `OAuthAccount` (mapeamento) por causa da colisão com `Account` financeira.
- **Geração de ocorrências**: como não há servidor sempre-on garantido, materializar sob demanda (no load do dashboard) cobrindo uma janela à frente, sempre idempotente. Um cron (Vercel Cron / job no VPS) pode complementar.
- **Forecast alternativo**: hoje a projeção de categoria = orçado. Dá pra somar uma média móvel (últimos 3 meses) como segunda linha "tendência" — fica pra depois.
- **Open Finance (Pluggy/Belvo)**: importação automática de transações mata a fadiga de lançamento manual. Maior alavanca de adoção e caminho natural pra comercializar (LEAP Tech). Fora do MVP, mas o schema já comporta.
- **Offline-first completo** (fila de sync robusta com conflitos): refinamento depois da fase 6.
