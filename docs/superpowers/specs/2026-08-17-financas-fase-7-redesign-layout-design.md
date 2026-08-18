# Fase 7 — Redesign de layout, sistema visual "Cofre" e adaptação para desktop

**Data:** 2026-08-17
**Status:** aprovado pelo usuário (brainstorming), pendente de plano de implementação
**Referência visual (fonte da verdade):** `docs/design/referencia-visual.html`
**Registro das direções exploradas:** `docs/design/referencia-visual-v2.html`

---

## 1. Problema

O app está código-completo (Fases 0–6) e funcional, mas o layout foi construído mobile-only e nunca
adaptado. O diagnóstico abaixo é medido, não impressão:

| Achado | Evidência |
|---|---|
| **O app inteiro renderiza em Arial** | `app/layout.tsx:7` carrega a Geist e `globals.css:23-31` mapeia `--font-sans`, mas `globals.css:37` faz `body { font-family: Arial, Helvetica, sans-serif }` e sobrescreve. Nenhum elemento usa `font-sans`. |
| **Zero adaptação para desktop** | **0 ocorrências** de `sm:`/`md:`/`lg:`/`xl:` em todo `app/` e `components/`. Nenhum container com `max-w` em página nenhuma. |
| **Conteúdo estica sem limite** | `app/(app)/layout.tsx:42` — `<main className="flex-1 p-4 …">` sem `max-width`. Em 1920px cada card ocupa ~1900px. |
| **Painel é coluna única de 8 cards** | `app/(app)/dashboard/page.tsx:39` — `flex flex-col gap-4`. No monitor, scroll longo com largura desperdiçada. |
| **Nav mobile presa no desktop** | `components/BottomNav.tsx:93` — `fixed bottom-0` com FAB central; `main` reserva `pb-[calc(5rem+…)]` de espaço morto mesmo em tela grande. |
| **137 cores cravadas em 24 arquivos** | Fora do sistema de tokens. Dinheiro positivo usa **três** cores diferentes (`text-emerald-600`, `text-green-600`, `text-emerald-700`); negativo usa quatro (`red-600/700/500/400`). |
| **Contraste abaixo do mínimo no escuro** | `text-red-600` (#DC2626) sobre `--background` escuro (#0a0a0a) = **~4,1:1**, abaixo dos 4,5:1 exigidos. Todo valor negativo no modo escuro está ilegível por padrão. |
| **Padding duplicado no painel** | `(app)/layout.tsx:42` aplica `p-4` e `dashboard/page.tsx:39` aplica `px-4 py-4` por cima. |

**Sistema de tokens anêmico:** 6 tokens (`background`, `card`, `border`, `foreground`, `muted`,
`muted-foreground`). Sem cor primária, sem semântica de dinheiro, sem escala de raio, sem escala de densidade.

---

## 2. Decisões aprovadas

Cinco decisões, todas validadas visualmente com o usuário antes desta spec.

1. **Direção visual "Cofre"** — base azul-tinta profunda, acento em **latão**. Escolhida contra duas
   alternativas (índigo/brasa e violeta/noturno). Motivo: latão não aparece em painel financeiro
   convencional, conversa com o assunto (cofre, caixinhas, reserva) e, sendo acento quente e raro,
   não briga com o par frio/quente do dinheiro.
2. **Dinheiro sai do eixo verde/vermelho** — entrada é **fria** (`--positive`), saída é **quente**
   (`--negative`). Daltonismo vermelho-verde é o mais comum; o eixo frio/quente distingue melhor e
   elimina a estética de planilha contábil. O sinal `+`/`−` é sempre explícito: cor é reforço, nunca
   portadora única.
3. **Shell: sidebar fixa com rótulos no desktop**, `BottomNav` preservada no celular. Os 9 destinos
   navegáveis cabem na vertical, então **o hub `/mais` deixa de ter link no desktop** (a rota continua
   existindo e válida por URL — o celular depende dela).
4. **Painel em grade com seções nomeadas** — `BalanceCard` deixa de ser card e vira faixa de
   indicadores; os 8 cards se agrupam em *Fluxo*, *Para onde vai o dinheiro* e *A vencer*.
5. **Uma identidade, densidade por breakpoint** — nenhum componente duplicado. Mudam três variáveis
   (`--row-y`, `--block-p`, `--stack`), o tamanho da base tipográfica, e a tabela colapsa em lista.

### Decisões estruturais derivadas

- **Sem caixa dentro de caixa.** Agrupamento por espaço e fio de cabelo. Sobra a régua dupla antes de
  totais, que é convenção contábil e carrega significado.
- **Contraste de escala no lugar de contraste de moldura.** Rótulo 9px caixa-alta contra número 36px.
- **Não existe `--warning`.** O latão da ação já ocupa o matiz âmbar; um alerta em âmbar colidiria com
  "isso é clicável". Estados separados por significado: orçamento estourado usa `--negative` (é ruim),
  "a confirmar" usa chip neutro (é tarefa, não erro).
- **Rampa de gráficos alterna luminosidade, não só matiz.** Uma primeira versão variava só o matiz e
  fatias vizinhas ficavam a 1,06:1 — indistinguíveis em escala de cinza e para daltônicos. A rampa
  final tem pior par vizinho em **1,81:1**.

---

## 3. Sistema de design

**A fonte da verdade é o bloco `:root` de `docs/design/referencia-visual.html`.** Os valores não são
repetidos aqui para não haver duas verdades. A implementação transplanta aquele bloco para
`app/globals.css`.

### Adaptações obrigatórias no transplante

O arquivo de referência é standalone e usa `[data-theme="dark"]` por conveniência. **O app não deve
mudar de mecanismo.**

1. **Manter a classe `.dark`.** O tema já funciona via `.dark` no `<html>` + `@custom-variant dark
   (&:where(.dark, .dark *))` (`globals.css:3`), com script anti-flash no `<head>`
   (`app/layout.tsx:36-44`) e cookie `theme`. Três asserções em `test/ui/themeToggle.test.tsx`
   dependem de `document.documentElement` ter a classe `dark`. Os tokens escuros vão sob `.dark`,
   não sob `[data-theme]`.
2. **Registrar os tokens novos em `@theme inline`** (Tailwind v4, `globals.css:23-32`) para gerar as
   utilidades: `--color-primary`, `--color-primary-foreground`, `--color-positive`, `--color-negative`,
   `--color-border-strong`, `--color-chart-1`…`--color-chart-6`, mais `--radius-sm/md/lg`.
3. **Corrigir a fonte.** Remover `font-family: Arial…` do `body` e usar `var(--font-sans)`. Sem isso a
   Geist continua carregada e não usada.

### Componente de assinatura: `<Valor>`

Centraliza a renderização de dinheiro, hoje espalhada. Responsabilidades:

- rebaixa `R$` e centavos em tamanho/peso; o inteiro carrega a leitura;
- aplica `tabular-nums` (`font-variant-numeric`);
- emite o sinal explícito `+` / `−` (usar o menos real, U+2212, não hífen);
- aplica `--positive` / `--negative` como reforço;
- variantes `hero` / `kpi` / `tab` (a `tab` usa `--font-mono`, para a coluna de valores formar uma
  borda vertical reta no extrato denso).

**Risco verificado e descartado:** quebrar o valor em `<span>`s quebraria `getByText("R$ 4.280,15")`,
porque o Testing Library exige o texto num único elemento. Medido: **zero** asserções de `R$` no DOM em
todo `test/`. O único teste de dinheiro é unitário sobre `formatCents` e não toca o DOM. Nenhum teste
quebra.

---

## 4. Shell responsivo

Dois breakpoints, cada um com um motivo distinto.

| Breakpoint | O que muda | Motivo |
|---|---|---|
| **`lg` (1024px)** | Sidebar aparece; `BottomNav` some; o `pb` reservado para a nav some | Abaixo disso a sidebar com rótulos espremeria o conteúdo. Celular e tablet retrato ficam com a nav de abas. |
| **`md` (768px)** | Extrato vira tabela; KPIs lado a lado; densidade compacta | Densidade é decisão de largura disponível, independente de qual navegação está na tela. |

### `app/(app)/layout.tsx`

- Vira grade de duas colunas a partir de `lg`: sidebar de largura fixa + área de conteúdo.
- `main` ganha `mx-auto w-full max-w-[1280px]` — é a mudança que sozinha melhora **as 11 rotas do
  shell de uma vez**, porque hoje nada limita a largura.
- Remove o `p-4` do `main` — o padding passa a ser responsabilidade de cada rota, eliminando o padding
  duplicado do painel.
- O `WorkspaceSwitcher` migra do header para o topo da sidebar no desktop; no celular continua no header.

### Sidebar (componente novo)

Nove destinos, em duas seções nomeadas mais um rodapé:

- **Principal** — Painel, Lançamentos, Contas
- **Planejamento** — Orçamento, Caixinhas, Recorrências, Categorias
- **Rodapé** — Espaços, Perfil

Item ativo usa `--primary` com `--primary-foreground`. O quick-add vira botão primário no cabeçalho da
área de conteúdo (não FAB flutuante) e ganha atalho de teclado.

### `BottomNav`

Preservada como está estruturalmente (5 slots com FAB central). Muda apenas: `blue-600` → `--primary`,
e passa a ser ocultada a partir de `lg`.

---

## 5. Composição por rota

15 rotas visuais. `app/page.tsx` é só `redirect("/dashboard")` e não tem tratamento visual.

### Sob o shell `(app)` — 11 rotas

| Rota | Mudança |
|---|---|
| `/dashboard` | Grade com seções nomeadas. `BalanceCard` → faixa de 3 indicadores. *Fluxo*: Projeção (2fr) + Entradas/saídas (1fr). *Para onde vai o dinheiro*: Donut + Orçado×gasto + Ao longo do tempo (3 col). *A vencer*: Futuros + Faturas (2 col). Remover o `px-4 py-4` duplicado. |
| `/lancamentos` | Extrato vira **tabela** a partir de `md` (Descrição / Categoria / Valor, valores em mono alinhados à direita); lista abaixo disso. `TxFilters` vira barra horizontal no desktop. |
| `/contas` | Ativos e Cartões em duas colunas a partir de `md`; `AccountCard` sem caixa aninhada. |
| `/contas/[id]` | Cabeçalho com indicadores do cartão + faturas como tabela com régua dupla no total. |
| `/mais` | Mantida e restilizada (o celular depende dela). **Sem link no desktop.** |
| `/mais/orcamento` | `BudgetManager` com medidor usando `--primary` / `--negative`; chip "Estourado" neutro→negativo. |
| `/mais/caixinhas` | Cards de caixinha em grade a partir de `md`; extrato interno com o mesmo padrão de fios. |
| `/mais/categorias` | Árvore com indentação por fio, não por caixa. |
| `/mais/recorrencias` | Lista → tabela a partir de `md`. |
| `/mais/espacos` | Cards de espaço com as cores por `kind` migradas para tokens. |
| `/mais/perfil` | Bloco único; `ThemeToggle` restilizado; "Sair" com tratamento destrutivo (não primário). |

### Fora do shell — 4 rotas

São pequenas (12–23 linhas) e hoje não têm tratamento nenhum.

| Rota | Mudança |
|---|---|
| `/login` | Composição centrada com `max-w`, marca em latão, botão Google no sistema novo. |
| `/onboarding` | Mesma moldura do login. |
| `/invite/[token]` | Mesma moldura; estados de convite válido/inválido usando neutro e `--negative`. |
| `/~offline` | Mesma moldura; tom informativo neutro (não é erro). |

---

## 6. Componentes

30 componentes em `components/`. A varredura de cor cravada acusa **137 ocorrências em 24 arquivos** —
a maior parte da substituição é mecânica (`text-red-600` → `text-negative`, `bg-blue-600` →
`bg-primary`, `ring-blue-500` → `ring-ring`).

**Reestruturação real (não só troca de cor):** `BalanceCard` (vira faixa), `TxList` (vira tabela
responsiva), `BottomNav` (tokens + ocultar em `lg`), `AccountCard`, `BudgetVsActualCard`,
`UpcomingCard`, `UpcomingInvoicesCard`, `CashflowCard`, e os componentes Recharts
(`ProjectionChart`, `CategoryDonut`, `CategoryOverTimeCard`), que hoje leem cor via `var(--card)` e
passarão a ler a rampa `--chart-*`.

**Novos:** `Valor`, `Sidebar`, `AppShell` (a grade responsiva), `SectionRule` (o título de seção com fio).

---

## 7. Estratégia de teste e verificação

### O que já protege

Os 16 arquivos em `test/ui/` consultam por **papel e texto acessível**: 52 `getByRole`, 14 `getByText`,
11 `getByLabelText`. Só há **3** `toHaveClass`, todos sobre a classe `dark` do `documentElement` —
mecânica de tema, não estilo. **Os 240 testes sobrevivem a um restyle** e funcionam como rede de
regressão, desde que papéis, rótulos e nomes acessíveis não mudem.

**Regra para a implementação:** mudar aparência é livre; mudar `role`, `aria-label` ou texto visível de
controle exige atualizar o teste correspondente **no mesmo commit**, nunca depois.

### O buraco de cobertura

14 componentes **não têm teste** — e são exatamente onde o redesign mexe mais: `BalanceCard`,
`ProjectionChart`, `CashflowCard`, `UpcomingCard`, `UpcomingInvoicesCard`, `BudgetVsActualCard`,
`CategoryOverTimeCard`, `TxList`, `TxFilters`, `AccountCard`, `Numpad`, `BottomNav`,
`PlaceholderCard`, `NovaContaButton`.

Testes novos exigidos (mínimo):

1. `Valor` — sinal explícito, centavos rebaixados, classe semântica correta por sinal, `formatCents`
   preservado.
2. `AppShell` — sidebar presente e `BottomNav` ausente acima de `lg`; o inverso abaixo. (jsdom não
   aplica media query por padrão: usar `matchMedia` stub — já existe `test/stubs/`.)
3. `TxList` — colapso tabela↔lista.
4. `BottomNav` — item ativo por rota.

### Gates por task

Os mesmos da Fase 2 em diante, pela lição já registrada (vitest stripa tipos sem checar):

- `npm test` (240 + novos)
- `npm run build` — roda ESLint com `no-explicit-any` como **erro**
- `npx tsc --noEmit`

### Verificação visual

Subagents só validam build/tsc/vitest — navegação real no browser não. A conferência de contraste está
resolvida por construção (todos os tokens verificados por cálculo, AA nos dois temas, inclusive texto
sobre `--card` e `--muted`), mas **o smoke manual do usuário continua sendo o gate final** e deve
cobrir: os dois temas, os dois breakpoints, e o PWA instalado no celular.

---

## 8. Fora de escopo

- Mudança de comportamento, dados, actions, schema ou regra de negócio. Esta fase é **layout e sistema
  visual**. Nenhuma migration.
- Novas telas ou funcionalidades.
- O `esbuild` low remanescente do `npm audit` (exigiria override sob o vite ou bump do vitest).
- Os minors internos deferidos das Fases 3–6 (lista em `MEMORY.md`), exceto os que o redesign
  naturalmente resolve: botão azul em ação destrutiva, `zinc-100/200` colapsando em `bg-muted`, e o
  `ConfirmDialog` não sendo modal de verdade (será reavaliado ao restilizar).

---

## 9. Riscos

| Risco | Mitigação |
|---|---|
| **Escopo grande** — 15 rotas + 30 componentes numa rodada. O usuário optou por cobertura total sabendo do custo de revisão. | Plano fatiado por camada: fundação global primeiro (destrava as 11 rotas de uma vez), depois rota a rota. Gate de build/test por task. |
| **Regressão silenciosa de acessibilidade** ao trocar markup | Testes por papel já cobrem; a regra de "mudou papel, atualiza teste no mesmo commit" fecha o resto. |
| **Recharts lendo tokens** — os gráficos leem CSS vars em runtime; trocar a rampa pode gerar cor inesperada no tema oposto | Task específica para os 3 componentes de gráfico, verificando nos dois temas. |
| **O `--warning` removido** pode fazer falta em algum estado não mapeado | Levantar todos os usos de âmbar (`amber-*`, **16 ocorrências**) na task de varredura e classificar cada um como neutro ou negativo antes de remover. |
| **Sidebar e `/mais` divergindo** — dois lugares listando os mesmos destinos | Fonte única: um array de destinos compartilhado entre `Sidebar` e a página `/mais`. |

---

## 10. Próximo passo

Plano de implementação via `superpowers:writing-plans`, fatiado por camada e com gate de
`npm test` + `npm run build` + `tsc --noEmit` por task.
