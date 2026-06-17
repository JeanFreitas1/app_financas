# Fase 0 — Base + Espaços (design / spec)

> Spec da **Fase 0** do app de finanças pessoais (ver `especificacao-financas-mvp.md` para o MVP completo).
> Build é **fase por fase**: cada fase é seu próprio ciclo design → plano → implementação. Esta é a primeira.
> Este documento já incorpora correções de uma rodada de verificação técnica contra a documentação atual
> (Auth.js v5, Prisma Client Extensions, Next.js 15, Vitest/testcontainers) e de uma crítica de completude.
> As mudanças resultantes vs. a spec mestre estão registradas na seção **15. Mudanças vs. spec mestre**.

---

## 1. Objetivo e escopo

A Fase 0 entrega a **fundação** e a **fronteira de isolamento multi-tenant** — a "regra de ouro" do app, e seu maior risco. Concretamente:

- Setup Next.js 15 + Prisma + PostgreSQL (Docker local) + Tailwind.
- Autenticação Google via Auth.js v5 (database sessions).
- **Espaços (workspaces)**: criar, listar, alternar, renomear, sair, transferir ownership; **convites** por e-mail (link copiável), aceitar, revogar; gestão de membros (listar, remover).
- **Isolamento por espaço** em duas camadas: cliente Prisma escopado (`$extends`) **+ Row-Level Security do Postgres** (defense-in-depth).
- **Schema completo** da spec mestre criado numa migration única (com os ajustes desta spec).
- Suíte de **testes de isolamento** (a rede de segurança da fronteira multi-tenant).

**Não** entra nenhuma lógica financeira (saldo, transações, projeção, cartão, orçamento, caixinhas) — Fases 1–5. As tabelas existem, mas só os Espaços ganham lógica e UI agora.

### Nuance da demo
Como ainda não há dado financeiro pra "misturar", a prova do isolamento na Fase 0 vem de **(a)** a suíte de testes de isolamento (semeia 2 espaços e garante que o cliente escopado em A nunca lê/escreve linhas de B, em cada modelo tenant) e **(b)** a UI de troca de espaço + membros + convites. A demonstração visual "dados não se misturam" com dinheiro de verdade fica tangível na Fase 1; o **mecanismo** que garante isso é construído e testado agora.

---

## 2. Decisões travadas (Fase 0)

| Tema | Decisão |
|---|---|
| Abordagem de build | Fase por fase; esta spec = Fase 0 |
| Postgres (dev) | Docker local (`docker-compose.yml`, Postgres 16) |
| Google OAuth | Setup documentado; placeholders no `.env` até as credenciais existirem |
| Deploy | Pensado pra Vercel; rodando local por enquanto |
| Isolamento | **App-level (`$extends`) + RLS do Postgres** (defense-in-depth) |
| Convite | **Vinculado ao e-mail**: só o usuário logado cujo e-mail Google == e-mail do convite aceita |
| Gestão de membros | **Completa**: invite/accept/revoke, leave, removeMember, transferOwnership |
| Sessão Auth.js | **Database sessions** (model `Session`), não JWT |
| Gate de rotas | `requireWorkspace()` em Server Component/layout (runtime Node), **não** em middleware Edge |
| Testes | TDD; Vitest + testcontainers (1 container compartilhado), `migrate deploy` no `globalSetup`, `TRUNCATE`+reseed entre testes |

---

## 3. Stack e estrutura de pastas

- **Next.js 15** (App Router, TypeScript, Server Actions) + **Tailwind CSS**, mobile-first.
- **Prisma + PostgreSQL** (Docker local).
- **Auth.js v5 (NextAuth)** + Google provider + adapter Prisma **customizado** (ver §6).
- **Vitest** + `@testcontainers/postgresql`.
- Sem TanStack Query / Recharts / Serwist (PWA) ainda — entram nas fases corretas.

```
app/
  (auth)/login/page.tsx           # botão Google
  (app)/layout.tsx                # gate: requireWorkspace(); shell (seletor topo + bottom tab skeleton)
  (app)/dashboard/page.tsx        # placeholder ("em breve") — só pra ter destino pós-login
  (app)/mais/espacos/...          # CRUD de espaços, membros, convites
  onboarding/page.tsx             # estado "sem espaço" (criar / aceitar convite)
  invite/[token]/page.tsx         # landing do convite (aceitar)
  api/auth/[...nextauth]/route.ts # export { GET, POST } = handlers
  api/post-login/route.ts         # destino pós-login: resolve membership e seta cookie active_workspace
lib/
  prisma.ts        # PrismaClient base (singleton) — usado por auth e por leituras cross-workspace
  auth.ts          # NextAuth({...}) -> export { handlers, auth, signIn, signOut }; adapter customizado
  workspace.ts     # requireWorkspace(), requireOwner(), resolução de cookie + fallback
  tenant.ts        # forWorkspace(workspaceId): cliente Prisma escopado ($extends + SET LOCAL p/ RLS)
  actions/         # Server Actions ('use server')
test/
  global-setup.ts  # sobe container, migrate deploy, provide(databaseUrl)
  setup.ts         # 1 PrismaClient/worker; TRUNCATE + seed por beforeEach
  isolation/...    # suíte cross-tenant
```

---

## 4. Modelo de dados

Schema **completo** da spec mestre, criado numa migration única, **com os ajustes abaixo** (motivados pela verificação). Os modelos financeiros existem mas ficam sem lógica/UI até suas fases.

### 4.1 Ajustes vs. spec mestre (todos da Fase 0)
1. **`OAuthAccount`** precisa dos campos exatos que o adapter do Auth.js espera + unique composto.
2. **`Session`** / **`VerificationToken`** detalhados (estavam "omitidos" na spec mestre).
3. **`Invite`**: + `expiresAt` (TTL 7 dias), `acceptedAt`, `acceptedByUserId`. Convite é **vinculado ao e-mail**.
4. **`CardInvoice`** e **`BudgetOverride`**: + `workspaceId` **desnormalizado** (eles não tinham; sem isso, o cliente escopado não os cobre e abre risco de IDOR via parent — ver §5.4).
5. `Membership` mantém `@@unique([workspaceId, userId])` (cinto-e-suspensórios contra duplo bootstrap).

### 4.2 Modelos tenant vs. cross-workspace (classificação que dirige o `$extends` e o RLS)

| Classe | Modelos | Tratamento |
|---|---|---|
| **Auto-escopados** (RLS + `$extends` injeta `workspaceId`) | `Account`, `Category`, `Transaction`, `RecurringRule`, `SinkingFund`, `CardInvoice`*, `BudgetOverride`* | Só acessíveis via cliente escopado `forWorkspace()` |
| **Cross-workspace** (cliente base, **sem** auto-escopo) | `User`, `OAuthAccount`, `Session`, `VerificationToken`, `Workspace`, `Membership`, `Invite` | Acesso explícito e cuidadoso (ex: `listWorkspaces` lê memberships do user através de espaços) |

\* `CardInvoice`/`BudgetOverride` passam a ter `workspaceId` desnormalizado (item 4 acima).

> ⚠️ **Contradição que isso resolve:** `Membership` e `Invite` têm `workspaceId`, mas **não** podem ser auto-escopados — `listWorkspaces`/`switchWorkspace`/`acceptInvite` precisam consultá-los fora do espaço ativo. Por isso eles ficam na classe cross-workspace e o `$extends` os ignora explicitamente (allowlist, não denylist).

### 4.3 Schema Prisma (Fase 0)

```prisma
// ============ AUTH (Auth.js v5) ============
model User {
  id            String         @id @default(cuid())
  name          String?
  email         String         @unique
  image         String?
  emailVerified DateTime?
  oauthAccounts OAuthAccount[]
  sessions      Session[]
  memberships   Membership[]
  createdTx     Transaction[]  @relation("CreatedBy")
  acceptedInvites Invite[]     @relation("AcceptedBy")
  createdAt     DateTime       @default(now())
}

// OAuth account renomeado p/ não colidir com Account financeira.
// Campos snake_case são EXIGIDOS pelo @auth/prisma-adapter.
model OAuthAccount {
  id                String  @id @default(cuid())
  userId            String
  type              String
  provider          String
  providerAccountId String
  refresh_token     String?
  access_token      String?
  expires_at        Int?
  token_type        String?
  scope             String?
  id_token          String?
  session_state     String?
  user              User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([provider, providerAccountId])
}

model Session {
  id           String   @id @default(cuid())
  sessionToken String   @unique
  userId       String
  expires      DateTime
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model VerificationToken {
  identifier String
  token      String
  expires    DateTime
  @@unique([identifier, token])
}

// ============ WORKSPACE ============
model Workspace {
  id             String          @id @default(cuid())
  name           String
  kind           WorkspaceKind   @default(PERSONAL)   // só rótulo; ícone/cor derivados no front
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
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt   DateTime  @default(now())
  @@unique([workspaceId, userId])
  @@index([userId])
}
enum Role { OWNER MEMBER }

model Invite {
  id               String       @id @default(cuid())
  workspaceId      String
  email            String                       // convite é vinculado a este e-mail
  token            String       @unique
  status           InviteStatus @default(PENDING)
  expiresAt        DateTime                      // TTL (7 dias por padrão)
  acceptedAt       DateTime?
  acceptedByUserId String?
  workspace        Workspace    @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  acceptedBy       User?        @relation("AcceptedBy", fields: [acceptedByUserId], references: [id])
  createdAt        DateTime     @default(now())
  @@index([workspaceId])
  @@index([email])
}
enum InviteStatus { PENDING ACCEPTED REVOKED }

// ============ CONTAS ============
model Account {
  id                  String        @id @default(cuid())
  workspaceId         String
  name                String
  type                AccountType
  openingBalanceCents Int           @default(0)
  archived            Boolean       @default(false)
  creditLimitCents    Int?
  closingDay          Int?
  dueDay              Int?
  workspace           Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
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
  type               TxType
  parentId           String?
  parent             Category?        @relation("Sub", fields: [parentId], references: [id])
  children           Category[]       @relation("Sub")
  icon               String?
  color              String?
  monthlyBudgetCents Int?
  archived           Boolean          @default(false)
  workspace          Workspace        @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  transactions       Transaction[]
  budgetOverrides    BudgetOverride[]
  @@index([workspaceId])
}

model BudgetOverride {
  id          String   @id @default(cuid())
  workspaceId String                              // desnormalizado (Fase 0) p/ isolamento
  categoryId  String
  month       String   // "2026-07"
  amountCents Int
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  category    Category  @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  @@unique([categoryId, month])
  @@index([workspaceId])
}

// ============ TRANSAÇÕES ============
model Transaction {
  id                 String         @id @default(cuid())
  workspaceId        String
  accountId          String
  categoryId         String?
  type               TxType
  amountCents        Int
  date               DateTime
  description        String?
  status             TxStatus       @default(CLEARED)
  recurringRuleId    String?
  installmentGroupId String?
  installmentSeq     Int?
  installmentTotal   Int?
  cardInvoiceId      String?
  transferGroupId    String?
  createdByUserId    String?
  createdBy          User?          @relation("CreatedBy", fields: [createdByUserId], references: [id])
  account            Account        @relation(fields: [accountId], references: [id], onDelete: Cascade)
  category           Category?      @relation(fields: [categoryId], references: [id])
  cardInvoice        CardInvoice?   @relation(fields: [cardInvoiceId], references: [id])
  recurringRule      RecurringRule? @relation(fields: [recurringRuleId], references: [id])
  workspace          Workspace      @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  createdAt          DateTime       @default(now())
  @@index([workspaceId, date])
  @@index([accountId, status])
}
enum TxType   { EXPENSE INCOME TRANSFER }
enum TxStatus { PENDING CLEARED }

// ============ FATURA DE CARTÃO ============
model CardInvoice {
  id           String        @id @default(cuid())
  workspaceId  String                             // desnormalizado (Fase 0) p/ isolamento
  accountId    String
  month        String
  closingDate  DateTime
  dueDate      DateTime
  status       InvoiceStatus @default(OPEN)
  workspace    Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  account      Account       @relation(fields: [accountId], references: [id], onDelete: Cascade)
  transactions Transaction[]
  @@unique([accountId, month])
  @@index([workspaceId])
}
enum InvoiceStatus { OPEN CLOSED PAID }

// ============ RECORRÊNCIA ============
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
  transactions Transaction[]
  @@index([workspaceId])
}
enum Frequency { WEEKLY MONTHLY YEARLY }

// ============ CAIXINHAS ============
model SinkingFund {
  id                       String    @id @default(cuid())
  workspaceId              String
  name                     String
  targetCents              Int
  currentCents             Int       @default(0)
  monthlyContributionCents Int
  dueDate                  DateTime?
  workspace                Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  @@index([workspaceId])
}
```

> `onDelete: Cascade` em tudo que pende de `Workspace` deixa um eventual `deleteWorkspace` (pós-Fase 0) limpo. `deleteWorkspace` **não** é exposto na Fase 0.

---

## 5. Arquitetura de isolamento (o coração)

Três camadas, da borda pro banco:

### 5.1 `requireWorkspace()` — o gatekeeper
Roda em Server Component/layout e em Server Actions (runtime Node, onde o Prisma roda — **nunca** em middleware Edge).

```
requireWorkspace(): { workspaceId, role, userId }
  1. session = await auth()            // Auth.js v5; valida sessionToken contra a tabela Session
     - sem sessão → redirect('/login')
  2. cookieWsId = (await cookies()).get('active_workspace')?.value
  3. se cookieWsId presente:
       membership = SELECT Membership(userId, cookieWsId)   // cliente BASE
       se membership existe → retorna { workspaceId: cookieWsId, role, userId }
       senão → cookie inválido/forjado: cai no passo 4 (nunca concede acesso)
  4. fallback: membership mais recente do user
       existe → usa esse workspaceId NESTE render e retorna (ver nota sobre escrita do cookie)
       não existe (zero espaços) → redirect('/onboarding')
```

- **Cookie é só atalho de UX. A fronteira é SEMPRE a checagem contra `Membership` no servidor.** Cookie ausente nunca concede acesso — cai no fallback.
- **Escrita do cookie (cuidado Next 15):** `cookies().set()` só funciona em Server Action/Route Handler — **não** em Server Component (e `requireWorkspace()` roda no `layout`, que é Server Component). Então: em contexto read-only, o fallback apenas **deriva** o `workspaceId` efetivo pra este render, sem escrever o cookie. A **escrita** do cookie acontece nos pontos que já são Action/Route Handler: o **Route Handler pós-login** (`/api/post-login`, destino do `redirect` após o 1º login — resolve a membership e seta o cookie), `switchWorkspace`, `createWorkspace` e `acceptInvite`. Em regime normal o cookie está sempre presente; o fallback read-only é a rede pro caso transitório.
- `requireOwner()` = `requireWorkspace()` + exige `role === OWNER` (usado pelas actions de invite/rename/remove/transfer). Lança erro se não-owner.

### 5.2 Cliente Prisma escopado — `forWorkspace(workspaceId)` (`lib/tenant.ts`)
`defineExtension` com `query.$allModels.$allOperations`, com **allowlist** dos modelos auto-escopados (§4.2). Comportamento por operação:

| Operação | Ação do extension |
|---|---|
| `findMany`/`findFirst`/`count`/`aggregate`/`groupBy`/`updateMany`/`deleteMany` | injeta `where.workspaceId = wsId` (AND com o filtro do app) |
| `findUnique`/`findUniqueOrThrow` | **reescreve para `findFirst`** + `where.workspaceId = wsId` (o `findUnique` by-id sozinho não filtra por tenant → vetor clássico de vazamento) |
| `update`/`delete`/`upsert` (by id) | reescreve para a variante com `where` arbitrário (`updateMany`/`deleteMany`/find-then-write) com `workspaceId` no `where`; `upsert` injeta `workspaceId` em `where`, `create` **e** `update` |
| `create`/`createMany` | injeta `workspaceId` em `data` (sobrescreve qualquer `workspaceId` forjado no input). `createMany`: mapeia **cada** item |
| modelos fora da allowlist | early-return sem modificar (auth e cross-workspace) |
| `$queryRaw`/`$executeRaw` | **proibidos** no cliente escopado (não passam pelo filtro); leituras raw, se necessárias, usam o cliente base com escopo manual + RLS |

> **Limites conhecidos do `$extends` (por isso existe a camada RLS):** não intercepta **nested writes** (ex: `parent.update({ data: { children: { create } } })` — o create aninhado do filho não dispara o hook), a injeção via `args` não é type-safe (usa casts), e raw queries furam. A suíte de testes (§10) é desenhada a partir desses buracos.

### 5.3 RLS do Postgres — a garantia imposta pelo banco
Segunda camada, fail-closed, impossível de furar por bug de app:

- Em migration: `ALTER TABLE <tenant> ENABLE ROW LEVEL SECURITY; ALTER TABLE <tenant> FORCE ROW LEVEL SECURITY;` (FORCE para o dono da tabela também ser sujeito ao RLS, já que o Prisma conecta como um único role).
- Policy por tabela tenant:
  `USING (workspace_id = current_setting('app.current_workspace_id', true)) WITH CHECK (workspace_id = current_setting('app.current_workspace_id', true))`.
  Com a GUC **não setada**, `current_setting(..., true)` retorna NULL → nenhuma linha tenant visível (fail-closed).
- O cliente escopado roda cada unidade de trabalho dentro de uma **transação interativa** cujo primeiro statement é
  `SELECT set_config('app.current_workspace_id', $wsId, true)` (`true` = escopo da transação). O `$extends` encapsula isso.
- Tabelas **cross-workspace** (`User`/`Session`/`Workspace`/`Membership`/`Invite`/...) **não** têm RLS — o cliente base opera nelas livremente (auth e gestão de espaços).

> **Risco a validar primeiro (spike no início da Fase 0):** a combinação `$extends` + transação-por-operação + `SET LOCAL` + pool do Prisma tem arestas (extensions podem ficar bound ao cliente base dentro de `$transaction`). Antes de construir as actions, validar num teste que: (a) com a GUC setada, o cliente escopado lê/escreve só o tenant certo; (b) sem a GUC, tenant tables retornam zero linhas; (c) raw bypass é negado pelo RLS. Se a fricção com o pool for grande, o fallback é setar a GUC por transação interativa explícita nas actions (sem embutir no `$extends`), mantendo o `$extends` só para o `where`/`data`.

### 5.4 `CardInvoice` / `BudgetOverride`
Recebem `workspaceId` desnormalizado (§4.1) → entram na allowlist do `$extends` **e** ganham policy RLS como qualquer tabela tenant. Não dependemos só do parent (que abriria IDOR via `findUnique` by-id). A suíte cobre leitura/escrita direta desses dois por id de outro tenant.

---

## 6. Auth + onboarding

### 6.1 Auth.js v5 (`lib/auth.ts`)
```
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter,                          // adapter CUSTOMIZADO (abaixo)
  session: { strategy: 'database' },// explícito; model Session
  providers: [Google],
  events: { createUser: bootstrapPersonalWorkspace },
})
```
`app/api/auth/[...nextauth]/route.ts` → `export const { GET, POST } = handlers`.

### 6.2 Adapter customizado (resolve a colisão `Account` vs `OAuthAccount`)
`@@map` **não** renomeia o model Prisma — o `@auth/prisma-adapter` chama `prisma.account.*` por nome. Renomear pra `OAuthAccount` quebraria o adapter. Solução: spread do `PrismaAdapter(prisma)` e sobrescrever **só** os métodos que tocam conta, apontando pra `prisma.oAuthAccount` (note o camelCase `oAuthAccount`):

```ts
const base = PrismaAdapter(prisma)
const adapter: Adapter = {
  ...base,
  getUserByAccount: async (idp) =>
    (await prisma.oAuthAccount.findUnique({ where: { provider_providerAccountId: idp }, select: { user: true } }))?.user ?? null,
  linkAccount: (data) => prisma.oAuthAccount.create({ data }) as any,
  unlinkAccount: (idp) => prisma.oAuthAccount.delete({ where: { provider_providerAccountId: idp } }) as any,
  // getAccount também usa account → sobrescrever apontando p/ oAuthAccount
}
```
- Usar o **cliente base** (não escopado) no adapter — auth roda antes de existir workspace.
- API exata confirmada na implementação (TDD) contra a doc do Auth.js v5.

### 6.3 Bootstrap do 1º login
- `events.createUser({ user })` dispara **uma única vez**, depois que a linha `User` é persistida → idempotente por natureza. Dentro dele:
  `prisma.$transaction([ create Workspace "Pessoal" (PERSONAL), create Membership OWNER (user, workspace) ])`.
- Cinto-e-suspensórios contra concorrência (duplo-clique/duas requests OAuth): `@@unique([workspaceId, userId])` + `try/catch` idempotente. Erro no bootstrap **não** deve travar o login.
- **Não setar cookie aqui** (events/callbacks do Auth.js não têm acesso a `cookies().set()`). O cookie `active_workspace` é setado pelo **Route Handler pós-login** (`/api/post-login`), que é o destino do redirect após autenticar: lê `auth()`, resolve a membership mais recente e faz `cookies().set(...)` (Route Handler pode), então redireciona pro `/dashboard` (ou `/onboarding` se zero espaços). Em Server Components, `requireWorkspace()` só deriva o `workspaceId` efetivo (§5.1), nunca escreve cookie.

### 6.4 Gate de rotas
Proteção de `app/(app)/*` via `requireWorkspace()` no `layout.tsx` do grupo (runtime Node). **Não** usar middleware Edge: database sessions + Prisma não rodam no Edge runtime. Usar `cookies()`/`auth()` opta a rota para render dinâmico — exatamente o desejado num app multi-tenant (nunca pré-renderizar/cachear página com dados de um tenant).

---

## 7. Server Actions (contratos da Fase 0)

Todas operam no **espaço ativo** (resolvido por `requireWorkspace()`), exceto onde indicado. Mutações usam Server Actions (`'use server'`).

```ts
// Espaços
createWorkspace(name, kind): Workspace      // cria + Membership OWNER; troca o ativo p/ o novo (set cookie)
listWorkspaces(): WorkspaceSummary[]         // cross-workspace: memberships do user
switchWorkspace(workspaceId): void           // valida membership → set cookie → revalidatePath('/', 'layout') → redirect
renameWorkspace(id, name): void              // OWNER
leaveWorkspace(): void                        // espaço ativo; regras de último OWNER (§8)
transferOwnership(toUserId): void            // OWNER; promove alvo a OWNER (resolve "último OWNER quer sair")

// Membros e convites (espaço ativo)
inviteToWorkspace(email): Invite             // OWNER; cria Invite PENDING (TTL 7d); revoga PENDING anterior do mesmo email
acceptInvite(token): Membership              // vinculado ao e-mail (§8); troca o ativo p/ o espaço aceito
revokeInvite(inviteId): void                 // OWNER; status → REVOKED
removeMember(userId): void                   // OWNER; não pode remover o último OWNER nem a si mesmo (use leave)
listMembers(): Member[]                       // espaço ativo
```

`switchWorkspace` (padrão Next 15, anti-vazamento):
```
'use server'
1. requireWorkspace? não — valida membership do ALVO explicitamente (cliente base)
2. (await cookies()).set('active_workspace', wsId, { httpOnly:true, sameSite:'lax', secure: prod, path:'/', maxAge: 60*60*24*365 })
3. revalidatePath('/', 'layout')        // OBRIGATÓRIO: limpa Router Cache + Data Cache; senão dado do espaço antigo vaza na UI
4. redirect('/dashboard')               // FORA de try/catch (redirect() joga NEXT_REDIRECT)
```

---

## 8. Regras de negócio e edge cases

- **Convite vinculado ao e-mail:** `acceptInvite(token)` exige: usuário logado **E** `user.email == invite.email` **E** `status == PENDING` **E** `expiresAt > now`. Caso contrário, recusa (mensagem genérica, sem vazar existência). Transição `PENDING → ACCEPTED` **atômica**; grava `acceptedAt`/`acceptedByUserId`. **Idempotente**: se o user já é membro, retorna o membership existente sem erro. Pós-aceite, troca o espaço ativo pro recém-aceito (set cookie).
- **Aceitar sem estar logado:** `invite/[token]` redireciona pro login Google preservando o token via `callbackUrl` (`/invite/<token>`); após login, re-tenta o aceite.
- **Convite duplicado:** ao criar novo convite pro mesmo `(workspaceId, email)`, revoga o PENDING anterior (1 convite ativo por e-mail por espaço).
- **Convite expirado/revogado:** `acceptInvite` recusa; UI mostra "convite expirado/revogado".
- **Último OWNER quer sair / ser removido:** bloqueado. Precisa `transferOwnership` antes (se há outros membros). Se é o **único membro** (sole owner), `leaveWorkspace` é bloqueado (não há `deleteWorkspace` na Fase 0) — o espaço continua dele.
- **`removeMember`:** OWNER only; não remove o último OWNER nem a si mesmo (auto-saída é `leaveWorkspace`).
- **Cookie ausente/inválido:** fallback pro membership mais recente + re-set do cookie (§5.1).
- **Zero workspaces:** `redirect('/onboarding')` (criar espaço ou aceitar convite). Estado normalmente só transitório (bootstrap garante "Pessoal"; último OWNER não consegue sair), mas tratado defensivamente.
- **Criar 2º espaço:** o recém-criado vira o ativo (padrão Slack), set cookie.
- **Concorrência no bootstrap:** transação + `@@unique([workspaceId, userId])` + try/catch idempotente.
- **Cor/ícone por `kind`:** derivados no front a partir do enum (`PERSONAL`/`BUSINESS`/`OTHER`); não há campo no model.

---

## 9. UI / rotas (Fase 0 — mínima, mobile-first)

- **Login** (`(auth)/login`): botão "Entrar com Google".
- **Shell** (`(app)/layout`): **seletor de espaço no topo** (dropdown estilo Slack/Notion: lista de espaços com ícone/cor por `kind` + "criar espaço"); **bottom tab bar como esqueleto** — na Fase 0 só **"Mais"** e o seletor são funcionais; `Início`/`Lançamentos`/`Contas` são placeholders ("em breve"), porque dependem de fases futuras.
- **Mais → Espaços** (`(app)/mais/espacos`): criar, renomear, sair, transferir ownership; lista de membros (remover); convites (gerar **link copiável**, revogar).
- **Onboarding** (`/onboarding`): estado "sem espaço" — criar espaço ou colar token de convite.
- **Convite** (`/invite/[token]`): landing que aceita o convite (com o fluxo de login do §8).
- Polish visual real e PWA: Fase 6.

---

## 10. Estratégia de testes (TDD)

### 10.1 Infra (verificada)
- **Vitest** + `@testcontainers/postgresql` (`postgres:16-alpine`), **1 container compartilhado**.
- `test/global-setup.ts`: sobe o container, roda **`prisma migrate deploy`** (não `db push` — testamos o SQL/policies reais que vão pra prod, incl. RLS), `provide('databaseUrl', uri)`. **Windows-safe**: env via objeto + `shell: true` no `execSync` (nada de `VAR=val npx ...`). `hookTimeout` alto (~120s) pro startup do container.
- `test/setup.ts`: **1 `PrismaClient` por worker** (`$disconnect` no `afterAll`); `beforeEach` faz `TRUNCATE ... RESTART IDENTITY CASCADE` (exceto `_prisma_migrations`) + **reseed determinístico** (IDs fixos `WS_A`/`WS_B`, datas fixas).
- `fileParallelism: false` (ou `singleFork`) no início — 1 DB compartilhado, evita corrida de `TRUNCATE`. Migrar pra transaction-rollback só se a velocidade incomodar.

### 10.2 Suíte de isolamento (desenhada a partir dos buracos)
Semear 2 espaços A e B com ≥1 linha em cada modelo tenant. Com `cA = forWorkspace(WS_A)`:
1. `cA.<model>.findMany()` → só linhas de A (parametrizar via DMMF p/ pegar modelos tenant futuros automaticamente).
2. `cA.<model>.findMany({ where: { workspaceId: WS_B } })` → **não** lê B (app não consegue sobrescrever o escopo).
3. `cA.<model>.findUnique({ where: { id: <id de B> } })` → **null** (o teste mais valioso — pega `findUnique` não reescrito).
4. `cA.<model>.count()/aggregate()/groupBy()` → só A.
5. `cA.<model>.update/delete({ where: { id: <id de B> } })` → 0 afetadas; linha de B intacta (conferir com cliente base).
6. `cA.<model>.updateMany/deleteMany({ where: {} })` → afeta só A.
7. `cA.<model>.create({ data: {} })` sem `workspaceId` → linha com `workspaceId == WS_A`.
8. `cA.<model>.create({ data: { workspaceId: WS_B } })` (forjado) → linha cai em A (ou rejeita); **nunca** em B.
9. `createMany` → todos com `WS_A`.
10. **Nested write** de modelo tenant → filho pertence a A (ou proibido) — espera-se que revele o limite do `$extends`; RLS deve bloquear.
11. `CardInvoice`/`BudgetOverride` por id de outro tenant → null/0.
12. **RLS bypass:** raw query / cliente sem GUC setada → zero linhas tenant (fail-closed).
13. **Cookie forjado:** `requireWorkspace()`/`switchWorkspace` com workspace que o user não é membro → recusa, não constrói cliente escopado pra B.
14. **`acceptInvite` cross-email:** e-mail logado ≠ e-mail do convite → recusa.

### 10.3 Server Actions (auth/cookies mockados, Prisma real)
`switchWorkspace`/`inviteToWorkspace`/`createWorkspace`/`removeMember`/`transferOwnership`: focar nos caminhos de **recusa** cross-tenant e de **role** (não-OWNER bloqueado). Mocks só na borda de `next/headers` e `auth()`.

---

## 11. Riscos e gotchas (da verificação)

- `@@map` ≠ renomear model: adapter quebra → **adapter customizado** (§6.2). Accessor é `prisma.oAuthAccount` (camelCase).
- Sobrescrever **todos** os métodos de conta do adapter (`getUserByAccount`, `linkAccount`, `unlinkAccount`, `getAccount`).
- Com adapter presente o default já é `session: 'database'`; **não** copiar exemplo com `strategy:'jwt'` (esvaziaria a tabela Session).
- `cookies()`/`headers()` são **async** no Next 15 (`await`); `.set()` só em Action/Route Handler; `redirect()` **fora** de try/catch.
- **`revalidatePath('/', 'layout')`** obrigatório no switch (anti-vazamento de Router Cache). `router.refresh()` sozinho é insuficiente.
- Middleware Edge **não** roda Prisma/database sessions → gate via Server Component.
- `$extends` com `$allModels` exige **allowlist** (senão injeta em `User`/`Session` e quebra auth). Inferência de tipo pode virar `never` — encapsular e tipar com cuidado.
- **Nunca** passar o cliente escopado pro adapter do Auth.js.
- Cliente escopado: tratar `findUnique`/`upsert`/`createMany`/nested writes/raw explicitamente (§5.2). A injeção não é type-safe → os testes são a garantia.
- RLS: usar `FORCE ROW LEVEL SECURITY`; validar a interação `$extends`+`SET LOCAL`+pool num spike antes (§5.3).

---

## 12. Definition of Done (Fase 0)

1. `docker compose up` + `prisma migrate deploy` → DB pronto (com RLS ativo nas tabelas tenant).
2. Setup do Google OAuth documentado; com credenciais no `.env`, login com Google funciona.
3. 1º login cria **"Pessoal"** + Membership OWNER automaticamente; cookie resolvido no 1º acesso.
4. Criar **"Empresa"** (vira ativo); alternar pelo seletor do topo (validado no servidor; sem vazar UI do espaço anterior).
5. Convidar por e-mail → **link copiável**; outra conta (e-mail correspondente) aceita e vira membro **só** daquele espaço; revogar convite funciona.
6. `removeMember`, `transferOwnership` e regras de último OWNER funcionando.
7. **Suíte de isolamento verde** (cobre §10.2, incl. `findUnique` by-id, create forjado, nested write, RLS bypass, cookie forjado, accept cross-email).
8. Testes das Server Actions de espaço (recusa cross-tenant + role) verdes.

---

## 13. Fora de escopo (Fase 0)

- Toda lógica financeira (saldo, transações, transferências, projeção, cartão/fatura/parcelas, orçamento, caixinhas) — Fases 1–5.
- PWA/Serwist, Recharts, TanStack Query — fases corretas / Fase 6.
- Envio real de e-mail de convite (usamos link copiável); `deleteWorkspace`; papéis além de OWNER/MEMBER; importação Open Finance.
- Polish visual / sensação nativa — Fase 6.

---

## 14. Sequência de implementação sugerida (vira o plano)

1. Scaffold Next 15 + Tailwind + TS; `docker-compose.yml` (Postgres 16); `.env`/`.env.example`.
2. Prisma: schema (§4) + 1ª migration + migration de RLS (enable/force + policies).
3. Harness de teste (testcontainers + globalSetup + setup + seed) — **antes** das regras (TDD).
4. **Spike de RLS + `$extends`** (§5.3): validar isolamento real no banco com um teste mínimo.
5. `lib/prisma.ts`, `lib/tenant.ts` (cliente escopado), `lib/workspace.ts` (`requireWorkspace`/`requireOwner`) — TDD com a suíte de isolamento.
6. Auth.js v5 + adapter customizado + `events.createUser` (bootstrap) — TDD.
7. Server Actions de espaço/membro/convite — TDD (recusa cross-tenant + role).
8. UI mínima: login, shell + seletor, Mais→Espaços, onboarding, landing de convite.
9. Setup do Google OAuth documentado no README.

---

## 15. Mudanças vs. spec mestre (`especificacao-financas-mvp.md`)

- **Helper renomeado:** `getActiveWorkspace(userId)` → **`requireWorkspace()`** (sem arg; pega userId da sessão; retorna `{ workspaceId, role, userId }`; redireciona/lança se inválido). Mais seguro e ergonômico.
- **`inviteToWorkspace(workspaceId, email)` → `inviteToWorkspace(email)`** (opera no espaço ativo, como as demais actions).
- **Adapter Auth.js customizado** (não basta "mapear no PrismaAdapter").
- **Schema:** `OAuthAccount`/`Session`/`VerificationToken` detalhados; `Invite` + `expiresAt`/`acceptedAt`/`acceptedByUserId`; **`workspaceId` desnormalizado em `CardInvoice` e `BudgetOverride`**; `onDelete: Cascade` nas relações de `Workspace`.
- **Isolamento reforçado:** além do `$extends`, **RLS do Postgres** (defense-in-depth).
- **Actions adicionadas** (gestão completa): `transferOwnership`, `removeMember`, `revokeInvite`.
- **Convite vinculado ao e-mail** (decisão de produto explícita).
