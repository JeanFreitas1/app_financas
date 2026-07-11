# Fase 6 — Dashboard + PWA (fase final) — Design (spec)

**Goal:** Fechar o MVP: app **instalável** (PWA com service worker via Serwist), **offline básico** (shell + últimas telas visitadas em cache), **polish mobile** ("sensação nativa": safe-areas/meta iOS, seletor de espaço estilo Slack/Notion, hub "Mais", tela Perfil com sair, **dark mode com toggle**), **drill-down do donut** (único gap literal da spec §7 — os 7 widgets já existem) e **quitação das 12 dívidas técnicas visíveis ao usuário** deferidas das Fases 1–5.

**Não-objetivos (deferidos pós-MVP):** lançamento offline com fila de sync (spec-mãe marca explicitamente como pós-fase 6); deploy (Fase 6 termina com o app pronto e instalável em localhost — deploy é passo separado); filtro "sem categoria" no extrato; dark mode de e-mails/telas de erro do Auth.js; consolidar minors de fatoração/teste remanescentes (seguem na memória como backlog); partição do cache offline por workspace.

## Decisões (brainstorming)

1. **Escopo = núcleo + dívidas de UX** — além do núcleo da spec (SW/offline, drill-down, polish), quitar os 12 deferidos que tocam UX real; minors puramente de fatoração/teste ficam de fora.
2. **Offline básico = shell + telas em cache** — abrir offline mostra as últimas telas visitadas com dados do cache (possivelmente desatualizados) + indicador "sem conexão". Escritas exigem conexão e falham com mensagem clara. Tela nunca visitada → página `/~offline`.
3. **Abordagem A (Serwist, network-first)** — `@serwist/next`; online, páginas vêm frescas do servidor (RSC segue fonte única da verdade) e o cache é efeito colateral; offline, serve a última cópia. Rejeitadas: SW artesanal (reimplementa precache/versionamento; spec-mãe nomeia Serwist) e TanStack Query persistido (contraria a arquitetura RSC das Fases 1–5; é o refinamento pós-fase 6 chegando cedo).
4. **Polish completo** — safe-areas + meta iOS, seletor de espaço estilizado, hub "Mais" + tela Perfil, **e dark mode**.
5. **Dark mode com toggle manual no Perfil** — 3 estados (Claro/Escuro/Sistema), persistido em **cookie** (servidor renderiza `<html class="dark">` sem flash); estilização por **tokens semânticos** (CSS vars), não sweep de `dark:` por componente.
6. **Cache offline é por dispositivo e mostra a última visita** — trocar de espaço e ficar offline pode mostrar a tela do espaço anterior; aceitável para app pessoal, o banner offline mitiga. Sem partição de cache por workspace.
7. **Logout limpa os caches de runtime** — dispositivo compartilhado não serve telas financeiras de sessão encerrada.
8. **Sem migration** — Fase 6 não toca schema.
9. **Execução direto na `main`** (padrão do repo desde a Fase 5, histórico linear), subagent-driven-development com review por task + review whole-branch final.

## Arquitetura & invariantes (travadas das Fases 1–5)

- Camadas: domínio puro (`lib/domain/*`) → núcleo `*With(db, ws)` → action via `defineAction` (zod → `withWorkspace`+RLS → `ActionResult`) → `lib/data/*` (`server-only`, wrapper abre `withWorkspace` só p/ RSC) → UI.
- **Dinheiro = centavos inteiros**; conversão reais↔centavos só na borda da UI (`reaisToCents`/`formatCents`).
- **`$queryRaw` fura a tenant extension** → SQL bruto leva `workspaceId` explícito; **nunca** `any` (ESLint `no-explicit-any` é ERRO no build).
- Multi-tenant: `findUnique`/`update`/`delete` by-id dependem da RLS dentro de `withWorkspace`.
- Optimistic UI = `onSuccess` invalidate + `router.refresh()` (listas são RSC).
- Versões pinadas **exatas** (sem caret).
- **Gate de toda task de código: `npm test` + `npx tsc --noEmit` + `npm run build` (os três).**

## 1. PWA / Offline (Serwist)

**Dependências novas:** `serwist` + `@serwist/next` v9 (versões exatas compatíveis com Next 15.5, pinadas no plano).

- **`next.config.ts`** envolvido por `withSerwistInit({ swSrc: "app/sw.ts", swDest: "public/sw.js", additionalPrecacheEntries: [{ url: "/~offline", revision }] })`. `revision` derivada no build (`crypto.randomUUID()` avaliado no config) — **não** `git rev-parse` (build deve funcionar fora de checkout git).
- **`app/sw.ts`**: `new Serwist({ precacheEntries: self.__SW_MANIFEST, skipWaiting: true, clientsClaim: true, navigationPreload: true, runtimeCaching: defaultCache, fallbacks: { entries: [{ url: "/~offline", matcher: request.destination === "document" }] } })`. O `defaultCache` de `@serwist/next/worker` já implementa a estratégia decidida: páginas/RSC network-first com cópia em cache, estáticos cache-first.
- **`app/~offline/page.tsx`**: página estática "Você está sem conexão" + botão "Tentar de novo" (reload). Servida só quando a navegação falha **e** não há cópia em cache da tela pedida.
- **Registro**: `SerwistProvider` (`@serwist/next/react`) no root layout, `swUrl="/sw.js"`, **desabilitado em dev** (`process.env.NODE_ENV === "development"`) — SW em dev envenena cache e atrapalha hot reload.
- **`OfflineBanner`** (client, no layout do app): escuta `online`/`offline` via `useSyncExternalStore(navigator.onLine)`; barra discreta "Sem conexão — dados podem estar desatualizados", `aria-live="polite"`. Sem network-probing ativo.
- **Escritas offline**: server actions falham com fetch error → mensagem legível "Sem conexão. Tente novamente." no chokepoint client que invoca actions (helper único, não por form).
- **`public/sw.js` gerado no build → `.gitignore`** (junto de artefatos correlatos do Serwist, ex: sourcemap).

## 2. Dark mode (tokens semânticos + cookie + toggle)

**Estilização — tokens, não sweep de `dark:`:**

- `globals.css`: `:root` define `--background`, `--card`, `--border`, `--foreground`, `--muted`, `--muted-foreground` (valores light); `.dark` redefine os mesmos tokens.
- Tailwind v4 `@theme inline` mapeia `--color-card: var(--card)` etc. → utilitários `bg-card`, `border-border`, `text-foreground`, `text-muted-foreground`.
- **Sweep mecânico único** nos componentes: `bg-white → bg-card`, `bg-gray-50 → bg-background`, `border-gray-200 → border-border`, `text-gray-900 → text-foreground`, `text-gray-500/600 → text-muted-foreground` (tabela exata de→para definida no plano). Cores **semânticas de domínio** (verde receita, vermelho despesa, azul ação, cores de categoria/espaço) permanecem literais — ganham ajuste de tom no dark apenas se ilegíveis.
- **Recharts**: tooltip/eixos/grid recebem cores via CSS var (`var(--card)`, `var(--border)`, `var(--muted-foreground)`) em `contentStyle`/props — senão tooltip branco em fundo escuro.

**Estado do tema — cookie `theme`, valores `light` | `dark` | `system` (ausente = `system`):**

- Root layout (server) lê o cookie: `dark` → renderiza `<html class="dark">`; `light` → sem classe; `system` → sem classe no server + **script inline mínimo no `<head>`** que aplica `.dark` conforme `prefers-color-scheme` **antes do primeiro paint** e escuta mudanças do SO (só em modo system). Zero flash em qualquer combinação.
- Toggle na tela Perfil (§3): três opções; grava via `document.cookie` (1 ano, `path=/`, `SameSite=Lax`) + aplica/remove a classe na hora. **Sem server action** — tema é preferência de dispositivo, não dado de workspace.
- `<meta name="theme-color">` acompanha o tema (media `prefers-color-scheme` + atualização pelo toggle) para a status bar seguir.

## 3. Polish mobile

**Safe-areas + meta iOS:**

- `viewport-fit=cover` no `Viewport`; `BottomNav` ganha `padding-bottom: env(safe-area-inset-bottom)` (altura via `calc`), header ganha `env(safe-area-inset-top)`.
- `appleWebApp` no metadata (`capable`, `statusBarStyle`, `title`) + **`apple-touch-icon` 180×180** (gerado a partir do 512 existente) — sem ele, iOS usa screenshot da página como ícone.
- Miudezas nativas em `globals.css`: `-webkit-tap-highlight-color: transparent`; `user-select: none` em elementos de navegação (conteúdo segue selecionável); `overscroll-behavior-y: none` no body (mata pull-to-refresh acidental no app instalado).

**Seletor de espaço (`components/WorkspaceSwitcher.tsx`, client):** substitui o `<select>`+"trocar" do header do `app/(app)/layout.tsx`:

- Botão: avatar quadrado arredondado com inicial do espaço + cor por `kind` (PERSONAL azul, BUSINESS âmbar — mesmas cores da tela Espaços) + nome + chevron.
- Aberto (popover): lista dos espaços com check no ativo; tap chama a **mesma** server action `switchWorkspace` existente; entrada "Gerenciar espaços" → `/mais/espacos`.
- Fecha em tap-fora/Esc. Popover simples com foco gerenciado; não é menu ARIA completo.

**Hub "Mais" (`app/(app)/mais/page.tsx`):** lista de navegação (ícone + label + chevron): Espaços, Categorias, Orçamento, Recorrências, Caixinhas, Perfil. `BottomNav`: "Mais" → `/mais` (o `isActive` por `startsWith` já cobre as subrotas).

**Tela Perfil (`app/(app)/mais/perfil/page.tsx`):**

- Avatar + nome + e-mail da sessão Google (via `auth()` do Auth.js; sem query nova).
- Toggle de tema (Claro/Escuro/Sistema — §2).
- Botão **Sair**: limpa os caches de runtime do SW (`caches.keys()` → `caches.delete`, helper `clearSwCaches()`) e então `signOut` — **primeiro botão de logout do app** (`signOut` existe em `lib/auth.ts` mas nunca foi ligado à UI).
- Versão do app no rodapé (lida do `package.json` em build time) — confirma update do PWA instalado.
- **Não entra:** edição de nome/foto (vêm do Google), exclusão de conta, notificações.

## 4. Dashboard — drill-down do donut

- `CategoryDonut`: tap na fatia **ou** na linha do ranking → `router.push("/lancamentos?categoryId=<id>&status=ALL")` — o extrato já aceita `categoryId` (infra pronta desde a Fase 2).
- Fatia/linha "Sem categoria" (`categoryId null`) não navega (não há filtro "sem categoria" no extrato; criar um não paga o custo).
- Affordance: linhas do ranking ganham chevron discreto + área de toque ≥ 44px.
- Demais widgets inalterados (spec §7 só pede drill no donut; orçamento já tem tela dedicada).

## 5. Dívidas técnicas a quitar (12 — as visíveis ao usuário)

**Diálogos nativos → UI própria:**
1. "+ nova" categoria usa `prompt()` → form inline/sheet no padrão do app.
2. Pagar fatura e arquivar conta usam `confirm()` → componente de confirmação próprio, reutilizável (`ConfirmDialog`), usado nos dois casos.

**Categorias (bugs de comportamento):**
3. `updateCategory` engole `parentId: null` (`parentId ?? c.parentId`) — impossível promover subcategoria a raiz. Corrigir com o padrão `=== undefined` (Fase 2).
4. `createCategory`/`updateCategory` não validam pai do mesmo `type` nem ciclo de reparent (só a UI barra) — validar na action.

**Robustez/consistência:**
5. Seed do bootstrap pode falhar silencioso (500 opaco no 1º login) → falha ruidosa com erro claro; count-guard de re-seed permanece.
6. `getUpcomingInvoices` mostra fatura CLOSED já vencida como "próxima" (spec-mãe §9: "a vencer") → filtrar `dueDate >= hoje`.
7. `daysToClosing` pode ficar negativo → clamp ≥ 0 (0 = "fecha hoje").
8. Página de caixinhas abre N+1 transações `withWorkspace` (um `getSinkingFundEntries` por fund) → batch em 1 transação.

**Forms/A11y:**
9. Inputs de fechamento/vencimento do cartão sem `step={1}` (browser aceita decimal).
10. QuickAdd: alternar para EXPENSE não reseta parcelas de estado anterior.
11. Banners de feedback sem `aria-live`.
12. `<li>` de erro renderizado fora de `<ul>` (HTML inválido, tela de orçamento).

Agrupados em 2–3 tasks por área no plano; cada correção com teste cobrindo o comportamento corrigido (TDD).

## Erros

- Offline + escrita → "Sem conexão. Tente novamente." (chokepoint client único).
- Offline + navegação sem cache → `/~offline` com "Tentar de novo".
- Reparent inválido (ciclo ou `type` divergente) → `ok:false` com mensagem específica ("Categoria não pode ser pai dela mesma ou de um ancestral"; "Pai deve ser do mesmo tipo").
- Seed do bootstrap falho → erro explícito no fluxo de 1º login (não 500 opaco).

## Testes

Suite hoje: 208. Novos (~25–30):

- **Actions/data (vitest + testcontainers):** promoção de subcategoria a raiz (`parentId: null`); rejeição de pai de `type` divergente e de ciclo (self e ancestral); `getUpcomingInvoices` não retorna CLOSED vencida; `daysToClosing` nunca negativo; extratos de caixinhas em 1 transação (assert de comportamento/igualdade de dados, não de contagem de round-trips); seed do bootstrap falha ruidoso.
- **Componentes (RTL/jsdom):** donut chama `router.push` com `categoryId` + `status=ALL` (e não navega no "Sem categoria"); `OfflineBanner` aparece/some nos eventos `online`/`offline`; toggle de tema grava cookie + classe no `<html>` (3 estados); `WorkspaceSwitcher` lista espaços/marca ativo/chama switch; hub Mais renderiza as 6 entradas; `ConfirmDialog` confirma/cancela (e Pagar fatura o usa); form "+ nova categoria" substitui `prompt()`; QuickAdd reseta parcelas no toggle EXPENSE.
- **Service worker: sem teste unitário** (runtime de browser; Serwist é lib madura). Cobertura indireta: `npm run build` gera `public/sw.js` (erro de config/compilação de `app/sw.ts` quebra o gate); comportamento offline validado no smoke manual.
- **Lembrete de matcher:** asserts com `formatCents` normalizam NBSP na string esperada (`.replace(/ /g, " ")` no recebido ou NBSP na esperada — lição da Fase 5).
- **Gate por task:** `npm test` + `npx tsc --noEmit` + `npm run build`.

## Critério de pronto

- Suite verde, `tsc` 0 erro, `build` 0 erro (com `public/sw.js` gerado).
- Critério da spec-mãe (§8): **"Instalável, dashboard completo, sensação nativa"**.
- **Smoke manual final no README** (seção "Smoke test (Fase 6 — final)") — consolida também os smokes pendentes das Fases 1–4; executado pelo usuário (subagents validam build/testes, não navegação real):
  1. `npm run build && npm start` → Chrome sinaliza instalável; instalar (desktop e Android se disponível; iPhone: Add to Home Screen no Safari).
  2. Visitar dashboard/lançamentos/contas → modo avião → reabrir: telas aparecem com banner "sem conexão"; tela nunca visitada cai em `/~offline`.
  3. Dark mode: alternar Claro/Escuro/Sistema no Perfil; sem flash no reload; gráficos legíveis no escuro; status bar acompanha.
  4. iPhone instalado: BottomNav com respiro acima do home indicator; ícone correto na home screen.
  5. Seletor de espaço: trocar espaço pelo dropdown novo; dados trocam; "Gerenciar espaços" navega.
  6. Hub Mais: 6 entradas navegam; Perfil mostra dados do Google; Sair desloga e limpa cache (reabrir offline após sair NÃO mostra telas financeiras).
  7. Drill-down: tap em fatia/linha do donut abre o extrato filtrado da categoria.
  8. Dívidas: promover subcategoria a raiz; criar categoria por form (sem `prompt()`); pagar fatura com dialog próprio; fatura vencida some de "próximas".
  9. Itens ainda pendentes dos smokes das Fases 1–4 (checklists existentes no README).

## Itens deferidos (pós-MVP)

- Lançamento offline com fila de sync (+ conflitos, optimistic real).
- Deploy (Vercel/VPS) — decisão separada, com banco gerenciado e OAuth de produção.
- Filtro "sem categoria" no extrato (habilitaria drill da fatia "Sem categoria").
- Partição do cache offline por workspace.
- Minors de fatoração/teste das Fases 2–5 que não tocam UX (ver memória: `spDate`→`noonSP`, `budgetOverviewWith`, idioms de teste, `reaisToCents` 3ª casa, reuso do núcleo de transfers no `payCardInvoice`, TOCTOU do withdraw documentado, etc.).
- `npx prisma format` na próxima mudança de schema (Fase 6 não tem migration).
