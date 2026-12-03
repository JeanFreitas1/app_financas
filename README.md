# App Finanças

Finanças pessoais com **espaços isolados** (ex.: Pessoal × Empresa, que nunca se misturam).
Mobile-first, instalável como PWA, com dashboard, projeção, cartão, orçamento e caixinhas.

## Stack

Next.js 15 (App Router, Server Actions) · React 19 · Prisma + Postgres 16 (RLS) · Auth.js com Google ·
Tailwind 4 · TanStack Query · Recharts · Serwist (service worker) · Vitest + Testcontainers · Playwright.

## Rodar local

1. `docker compose up -d` (sobe o Postgres; aguarde ficar *healthy*)
2. `npm install`
3. `npx prisma migrate deploy`
4. Copie `.env.example` para `.env`; gere `AUTH_SECRET` com `npx auth secret --raw`
5. Preencha `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` (ver abaixo)
6. `npm run dev` → http://localhost:3000

O service worker só roda em produção: `npm run build && npm start`.

### Google OAuth (dev)

1. https://console.cloud.google.com/ → criar projeto.
2. APIs e serviços → Tela de permissão OAuth → **External** → adicionar seu e-mail como *test user*.
3. Credenciais → Criar → **ID do cliente OAuth** → **Aplicativo da Web**.
   - JavaScript origins: `http://localhost:3000`
   - Redirect URI: `http://localhost:3000/api/auth/callback/google`
4. Copiar Client ID/Secret para o `.env`.

## Testes

| Comando | O que faz |
|---|---|
| `npm test` | Vitest: domínio, actions, isolamento por espaço (RLS) e UI. Precisa de Docker. |
| `npm run e2e` | Playwright: sobe o `next dev`, injeta uma sessão direto no banco (sem Google) e percorre as etapas 03–13 do guia. Primeira vez: `npx playwright install chromium`. |
| `npm run e2e:visual` | Semeia dados e fotografa todas as telas (2 temas × 2 tamanhos). |
| `npm run lint` | ESLint. |

Relatórios e screenshots do Playwright ficam em `%TEMP%/app-financas-e2e`, fora do projeto de propósito
(gravar dentro dispara o watcher do Next e recompila em loop).

**Smoke manual:** abra `GUIA-DE-TESTES.html` no navegador. Ele guia o teste passo a passo e gera um
relatório copiável no fim.

## Como o código se organiza

```
app/            rotas (App Router): (app) autenticado, (auth) login, onboarding, convite, ~offline, sw.ts
components/     UI (client e server components)
lib/actions/    Server Actions ("use server"); *.core.ts = mesma lógica sem "use server", para RSC e testes
lib/data/       leituras (server-only)
lib/domain/     regras puras, sem banco (saldo, projeção, fatura, recorrência, orçamento, caixinha)
lib/validation/ schemas zod das actions
lib/tenant.ts   isolamento por espaço: extension do Prisma + RLS no Postgres (2 camadas)
lib/date.ts     todo formatador de data (fuso America/Sao_Paulo) vive aqui
lib/money.ts    centavos ↔ reais
prisma/         schema e migrations
test/  e2e/     Vitest e Playwright
docs/design/    decisões do sistema visual "Extrato" (tokens em app/globals.css)
```

Regras que valem o projeto inteiro:

- **Toda** query e action passa por `withWorkspace` / `defineAction`, que escopam o Prisma ao espaço ativo.
  O Postgres tem RLS por cima, como segunda camada. Se vazar, mistura Pessoal com Empresa.
- Valores são sempre inteiros em centavos. Datas de negócio são `YYYY-MM-DD` no fuso de São Paulo.
- Transferência é um par espelhado de lançamentos ligado por `transferGroupId`.
- Recorrências, faturas e aportes de caixinha são materializados sob demanda, de forma idempotente,
  quando a tela que precisa deles carrega.

## Pendências conhecidas

- Transferência manual entre contas (`lib/actions/transfers.ts`) existe e é testada, mas o quick-add ainda não
  oferece o tipo "Transferência".
- Renomear/sair de espaço, transferir posse, revogar convite e remover membro existem como actions, sem tela.
- Convite é link-only (copiado à mão); não há envio de e-mail.

## Licença

Software proprietário, © 2026 Jean Freitas. Todos os direitos reservados. O uso, a cópia, a modificação e a
distribuição dependem de contrato de licença com o titular. Veja [LICENSE](LICENSE).
