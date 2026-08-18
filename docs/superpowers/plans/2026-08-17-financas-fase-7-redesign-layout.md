# Fase 7 — Redesign de layout, sistema visual "Cofre" e desktop — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o sistema visual do app inteiro pelo "Cofre" (tokens, tipografia, tratamento de dinheiro) e adaptar as 15 rotas para desktop com sidebar, grade e densidade por breakpoint — sem tocar em dados, actions ou regra de negócio.

**Architecture:** Fatiado por camada. A fundação (tokens + escalas + classes de componente em `app/globals.css` + `<Valor>`) vem primeiro porque destrava todo o resto; depois o shell responsivo (que sozinho conserta as 11 rotas de `(app)`); depois o sweep mecânico de cor; e só então rota a rota. Responsividade é **CSS puro** (variantes `md:`/`lg:` do Tailwind) — nada de JS medindo viewport, para não pagar flash de hidratação.

**Tech Stack:** Next 15.5.19 (App Router, RSC), React 19.2.7, Tailwind v4.3.3 (`@theme inline` + `@theme static` + `@layer components`), Recharts 3.8.1, Vitest 3.2.6 (jsdom + RTL para UI).

**Spec:** `docs/superpowers/specs/2026-08-17-financas-fase-7-redesign-layout-design.md`
**Fonte da verdade dos tokens:** `docs/design/referencia-visual.html` (bloco `:root`/`[data-theme="dark"]`, linhas 15–79, e o bloco de componentes, linhas 96–203)

---

## Global Constraints

- **Gate de TODA task de código, nesta ordem, os três com 0 erro:**
  1. `npm test`
  2. `npx tsc --noEmit`
  3. `npm run build`
  (`npm test` sobe testcontainers e demora alguns minutos no Windows — normal. PowerShell 5.1 não tem `&&`: rodar um comando por vez.)
- **Gate extra de cor** (a partir da Task 3, e obrigatório na Task 11):
  ```bash
  grep -rEn '(text|bg|border|ring|from|to|via|divide|fill|stroke|placeholder|accent|decoration|outline)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}' app components
  ```
  Esperado ao fim da Task 11: **nenhuma linha**. `lib/seed/defaultCategories.ts` fica fora — aquilo é **dado** (cor de categoria escolhida pelo usuário), não estilo.
- **Nenhum valor de cor fora de `:root`/`.dark` do `app/globals.css`.** Componente usa token (`bg-primary`, `text-negative`, `var(--chart-2)`), nunca hex nem cor de paleta Tailwind.
- **Fase de layout: zero mudança de comportamento.** Não tocar em `lib/actions/**`, `lib/data/**`, `lib/domain/**`, `prisma/**`. Sem migration. Sem query nova.
- **Regra de teste (da spec §7):** mudar aparência é livre; mudar `role`, `aria-label`, `aria-current` ou texto visível de controle **exige atualizar o teste no mesmo commit**, nunca depois.
- **Tasks de restyle não inventam teste falhando.** O gate delas é o trio + a varredura de cor. Só seguem TDD (teste vermelho antes) as tasks que criam componente novo ou mudam contrato de markup: 1, 2, 6 e 8.
- **Nunca `any`** — `@typescript-eslint/no-explicit-any` é ERRO no `npm run build`.
- **`formatCents` usa NBSP** (` `) entre `R$` e o número. Em assert, normalizar.
- Testes jsdom: primeira linha `// @vitest-environment jsdom`; sempre `afterEach(() => cleanup())`.
- Execução na branch atual **`feat/fase7-redesign-layout`**, um commit por task, mensagens `feat(fase7): …` / `refactor(fase7): …` / `test(fase7): …` / `docs(fase7): …`.
- **Três extensões deliberadas à referência** (a referência é standalone; o app precisa delas). Estão na Task 1 e não devem ser tratadas como desvio:
  - `--scrim` — cor do fundo escurecido de sheet/dialog (a referência não tem overlay).
  - `.chip-pos` — espelho de `.chip-neg`, para "completa" na caixinha.
  - `--elev-overlay` — o `--shadow-overlay` da referência renomeado, para não colidir com o namespace `--shadow-*` do Tailwind.
- **Mecanismo de tema não muda:** classe `.dark` no `<html>`, cookie `theme`, script anti-flash. Tokens escuros vão sob `.dark`, **não** sob `[data-theme]`.
- **`--font-sans` não existe como CSS var** (está em `@theme inline`, que não emite a variável). CSS cru usa `var(--font-geist-sans)`; componente usa a utilidade `font-sans`.

---

## Mapa de arquivos

**Novos (10):**
| Arquivo | Responsabilidade |
|---|---|
| `lib/nav.ts` | Fonte única dos 9 destinos navegáveis (Sidebar + hub `/mais`) |
| `components/Valor.tsx` | Renderização de dinheiro: sinal explícito, símbolo/centavos rebaixados, tom |
| `components/Sidebar.tsx` | Navegação do desktop (`lg+`), com `WorkspaceSwitcher` no topo |
| `components/QuickAddButton.tsx` | Botão primário do cabeçalho desktop + atalho de teclado `N` |
| `components/AppShell.tsx` | A grade responsiva (sidebar × conteúdo), apresentacional e testável |
| `components/SectionRule.tsx` | Título de seção com fio (`<h2 class="mlabel">` + régua) |
| `components/AuthShell.tsx` | Moldura centrada das 4 rotas fora do shell `(app)` |
| `test/helpers/valorText.ts` | Matcher de texto para o `<Valor>` (o valor vira vários `<span>`) |
| `test/ui/valor.test.tsx`, `test/ui/appShell.test.tsx`, `test/ui/bottomNav.test.tsx`, `test/ui/quickAddButton.test.tsx`, `test/ui/txList.test.tsx` | Cobertura nova exigida pela spec §7 |

**Modificados:** `app/globals.css`, `app/layout.tsx`, `app/manifest.ts`, `app/(app)/layout.tsx`, as 15 rotas visuais, e os componentes: `BalanceCard`, `TxList`, `TxFilters`, `BottomNav`, `AccountCard`, `BudgetVsActualCard`, `UpcomingCard`, `UpcomingInvoicesCard`, `CashflowCard`, `ProjectionChart`, `CategoryDonut`, `CategoryOverTimeCard`, `BudgetManager`, `SinkingFundManager`, `CategoryManager`, `RecurringManager`, `AccountFormSheet`, `QuickAddSheet`, `ConfirmBanner`, `ConfirmDialog`, `InvoicePayButton`, `NovaContaButton`, `Numpad`, `OfflineBanner`, `WorkspaceSwitcher`, `PlaceholderCard`, `ThemeToggle`, `LogoutButton`, `app/~offline/retry-button.tsx`. Teste tocado: `test/ui/sinkingFundManager.test.tsx` (Task 8).

**Ordem e dependências:** 1 antes de tudo (tokens + `<Valor>`). 2 depende de 1. 3–10 dependem de 1 e 2 e são independentes entre si. 11 fecha e só roda depois de 3–10.

---

### Task 1: Fundação visual — tokens "Cofre", escalas, classes de componente e `<Valor>`

Transplante do bloco `:root` da referência para `app/globals.css`, correção da fonte (o app renderiza em Arial hoje), registro dos tokens novos no Tailwind, e o componente de assinatura do sistema.

**Files:**
- Modify: `app/globals.css` (arquivo inteiro, 48 linhas → ~150)
- Modify: `app/layout.tsx:28` e `app/layout.tsx:38` (theme-color na paleta nova)
- Modify: `components/ThemeToggle.tsx:13` (mesma paleta)
- Modify: `app/manifest.ts:9-10` (mesma paleta)
- Create: `components/Valor.tsx`
- Create: `test/helpers/valorText.ts`
- Test: `test/ui/valor.test.tsx`

**Interfaces:**
- Consumes: `formatCents(cents: number): string` de `@/lib/money` (não muda).
- Produces:
  - Utilidades Tailwind novas: `bg-primary`, `text-primary-foreground`, `bg-primary-hover`, `ring-ring`, `text-positive`, `text-negative`, `border-border-strong`, `bg-chart-1`…`bg-chart-6`, `shadow-overlay`, `rounded-sm|md|lg` (redefinidos), `text-2xs|xs|sm|base|md|lg|xl|2xl` (redefinidos).
  - Classes de componente (camada `components`): `.valor`, `.valor .sym`, `.valor .cts`, `.btn`, `.btn-primary`, `.btn-ghost`, `.btn-danger`, `.field`, `.chip`, `.chip-neg`, `.chip-pos`, `.bloco`, `.mlabel`, `.meter`, `.meter.over`.
  - CSS vars de densidade: `--row-y`, `--block-p`, `--stack` (usar como `py-[var(--row-y)]`, `p-[var(--block-p)]`, `gap-[var(--stack)]`).
  - `components/Valor.tsx`:
    ```ts
    export type ValorVariante = "hero" | "kpi" | "tab" | "inline";
    export interface ValorProps {
      cents: number;                                  // com sinal: negativo = saída
      variante?: ValorVariante;                       // default "inline"
      sinal?: "auto" | "sempre" | "nunca";            // default "auto"
      tom?: "neutro" | "auto";                        // default "neutro"
      className?: string;
    }
    export function Valor(props: ValorProps): React.ReactElement;
    ```
  - `test/helpers/valorText.ts`: `export function valorText(esperado: string): (conteudo: string, el: Element | null) => boolean`

- [ ] **Step 1: Escrever o teste do `<Valor>` (vermelho)**

Criar `test/ui/valor.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Valor } from "@/components/Valor";
import { formatCents } from "@/lib/money";
import { valorText } from "../helpers/valorText";

afterEach(() => cleanup());

const semEspaco = (s: string) => s.replace(/[\s ]/g, "");

describe("Valor", () => {
  it("sinal 'sempre': positivo ganha + e negativo ganha o menos real (U+2212)", () => {
    const { container, rerender } = render(<Valor cents={540000} sinal="sempre" />);
    expect(container.querySelector(".valor")!.textContent!.startsWith("+")).toBe(true);
    rerender(<Valor cents={-111960} sinal="sempre" />);
    expect(container.querySelector(".valor")!.textContent!.startsWith("−")).toBe(true);
    expect(container.querySelector(".valor")!.textContent).not.toContain("-"); // hífen, não
  });

  it("sinal 'auto' (default): negativo mostra menos, positivo não mostra nada", () => {
    const { container, rerender } = render(<Valor cents={615000} />);
    expect(semEspaco(container.querySelector(".valor")!.textContent!)).toBe(semEspaco(formatCents(615000)));
    rerender(<Valor cents={-615000} />);
    expect(container.querySelector(".valor")!.textContent!.startsWith("−")).toBe(true);
  });

  it("sinal 'nunca': nem + nem −", () => {
    const { container } = render(<Valor cents={-5000} sinal="nunca" />);
    const txt = container.querySelector(".valor")!.textContent!;
    expect(txt.startsWith("+")).toBe(false);
    expect(txt.startsWith("−")).toBe(false);
  });

  it("rebaixa símbolo e centavos em elementos próprios", () => {
    const { container } = render(<Valor cents={428015} variante="hero" />);
    expect(container.querySelector(".valor .sym")!.textContent).toBe("R$");
    expect(container.querySelector(".valor .cts")!.textContent).toBe(",15");
  });

  it("tom 'auto' aplica a classe semântica pelo sinal; 'neutro' (default) não aplica nenhuma", () => {
    const { container, rerender } = render(<Valor cents={100} tom="auto" />);
    expect(container.querySelector(".valor")).toHaveClass("text-positive");
    rerender(<Valor cents={-100} tom="auto" />);
    expect(container.querySelector(".valor")).toHaveClass("text-negative");
    rerender(<Valor cents={-100} />);
    expect(container.querySelector(".valor")).not.toHaveClass("text-negative");
  });

  it("a variante 'tab' usa mono (coluna de valores reta no extrato)", () => {
    const { container } = render(<Valor cents={100} variante="tab" />);
    expect(container.querySelector(".valor")).toHaveClass("font-mono");
  });

  it("preserva formatCents: os dígitos renderizados são os mesmos, ignorando espaços", () => {
    const { container } = render(<Valor cents={-123456} sinal="sempre" />);
    const txt = container.querySelector(".valor")!.textContent!;
    expect(semEspaco(txt)).toBe("−" + semEspaco(formatCents(123456)));
  });

  it("valorText casa o texto mesmo com o valor quebrado em spans", () => {
    render(<Valor cents={10000} sinal="sempre" />);
    expect(screen.getByText(valorText("+R$ 100,00"))).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run test/ui/valor.test.tsx`
Expected: FAIL — `Failed to resolve import "@/components/Valor"`.

- [ ] **Step 3: Criar o helper de matcher**

Criar `test/helpers/valorText.ts`:

```ts
/**
 * O <Valor> quebra o dinheiro em <span>s (símbolo e centavos rebaixados), então
 * getByText("R$ 100,00") não acha — o Testing Library exige o texto num só nó.
 * Este matcher compara o textContent do nó raiz .valor ignorando espaços (o
 * formatCents usa NBSP, o CSS cria o respiro do símbolo com margin).
 */
export function valorText(esperado: string) {
  const limpa = (s: string) => s.replace(/[\s ]/g, "");
  const alvo = limpa(esperado);
  return (_conteudo: string, el: Element | null) =>
    el instanceof HTMLElement &&
    el.classList.contains("valor") &&
    limpa(el.textContent ?? "") === alvo;
}
```

- [ ] **Step 4: Criar o `<Valor>`**

Criar `components/Valor.tsx`:

```tsx
import { formatCents } from "@/lib/money";

export type ValorVariante = "hero" | "kpi" | "tab" | "inline";

export interface ValorProps {
  /** Centavos COM sinal — negativo é saída. Quem chama decide o sinal. */
  cents: number;
  variante?: ValorVariante;
  /** "auto" (default): só o negativo mostra sinal. "sempre": + e −. "nunca": nenhum. */
  sinal?: "auto" | "sempre" | "nunca";
  /** "neutro" (default): sem cor. "auto": --positive/--negative pelo sinal. */
  tom?: "neutro" | "auto";
  className?: string;
}

const VARIANTE: Record<ValorVariante, string> = {
  hero: "text-2xl font-semibold leading-none",
  kpi: "text-lg font-semibold leading-[1.1]",
  tab: "font-mono text-sm font-medium tracking-normal",
  inline: "",
};

const MENOS = "−"; // U+2212 MINUS SIGN — não é hífen

/** "R$ 1.234,56" → { simbolo: "R$", inteiro: "1.234", centavos: ",56" } */
function fatiar(cents: number) {
  const bruto = formatCents(cents);
  const digitos = bruto.replace(/^[^\d]*/, "");
  const simbolo = bruto.slice(0, bruto.length - digitos.length).trim();
  const virgula = digitos.lastIndexOf(",");
  return {
    simbolo,
    inteiro: virgula < 0 ? digitos : digitos.slice(0, virgula),
    centavos: virgula < 0 ? "" : digitos.slice(virgula),
  };
}

export function Valor({ cents, variante = "inline", sinal = "auto", tom = "neutro", className }: ValorProps) {
  const negativo = cents < 0;
  const { simbolo, inteiro, centavos } = fatiar(Math.abs(cents));

  const prefixo = sinal === "nunca" ? "" : negativo ? MENOS : sinal === "sempre" ? "+" : "";
  const cor = tom === "auto" && cents !== 0 ? (negativo ? "text-negative" : "text-positive") : "";

  return (
    <span className={["valor", VARIANTE[variante], cor, className].filter(Boolean).join(" ")}>
      {prefixo}
      <span className="sym">{simbolo}</span>
      {inteiro}
      {centavos && <span className="cts">{centavos}</span>}
    </span>
  );
}
```

- [ ] **Step 5: Reescrever o `app/globals.css`**

Substituir o conteúdo inteiro de `app/globals.css` por:

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

/* ══════════════════════════════════════════════════════════════════════════
   COFRE — tokens. Fonte da verdade: docs/design/referencia-visual.html.
   Nenhum valor de cor pode existir fora deste bloco.
   ══════════════════════════════════════════════════════════════════════════ */
:root {
  /* superfície e traço */
  --background: #FBFAF6;
  --card: #FFFFFF;
  --muted: #F2EFE7;
  --border: #E5E2D8;
  --border-strong: #BDB7A6;

  /* texto */
  --foreground: #12161F;
  --muted-foreground: #5C6473;

  /* ação — latão */
  --primary: #856120;
  --primary-hover: #6B4C16;
  --primary-foreground: #FFFFFF;
  --ring: #B8862B;

  /* dinheiro — eixo frio/quente, não verde/vermelho */
  --positive: #0E7C5A;
  --negative: #C0442E;

  /* gráficos — luminosidade alternada de propósito (pior par vizinho 1,81:1) */
  --chart-1: #B8862B; --chart-2: #2F5E96; --chart-3: #9B6FBF;
  --chart-4: #0B6355; --chart-5: #D4703A; --chart-6: #4A5464;

  /* elevação — só o que flutua de verdade (sheet, dialog, popover) */
  --elev-overlay: 0 14px 38px -10px rgb(18 22 31 / .22), 0 0 0 1px rgb(18 22 31 / .06);
  --scrim: rgb(18 22 31 / .38);

  /* densidade — as três únicas variáveis que mudam por breakpoint */
  --row-y: .5rem;
  --block-p: 1rem;
  --stack: 1.5rem;
}

.dark {
  --background: #0A0E17;
  --card: #111726;
  --muted: #161D2E;
  --border: #1E2739;
  --border-strong: #33415C;

  --foreground: #ECF0F7;
  --muted-foreground: #8695AE;

  --primary: #D9AF57;
  --primary-hover: #E5C077;
  --primary-foreground: #0A0E17;
  --ring: #D9AF57;

  --positive: #4FE0AC;
  --negative: #FF7A66;

  --chart-1: #F0C674; --chart-2: #4A7FBF; --chart-3: #C9A0E0;
  --chart-4: #1F8F7A; --chart-5: #F09A6B; --chart-6: #6B7688;

  --elev-overlay: 0 14px 38px -10px rgb(0 0 0 / .7), 0 0 0 1px rgb(255 255 255 / .07);
  --scrim: rgb(0 0 0 / .6);
}

/* celular respira mais: linha mais alta, bloco mais folgado, pilha mais aberta */
@media (max-width: 767px) {
  :root { --row-y: .875rem; --block-p: 1.125rem; --stack: 1.75rem; }
}

/* ── registro no Tailwind ───────────────────────────────────────────────────
   Cor entra como `inline` para a troca de .dark valer nas utilidades.        */
@theme inline {
  --color-background: var(--background);
  --color-card: var(--card);
  --color-muted: var(--muted);
  --color-border: var(--border);
  --color-border-strong: var(--border-strong);
  --color-foreground: var(--foreground);
  --color-muted-foreground: var(--muted-foreground);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-primary-foreground: var(--primary-foreground);
  --color-ring: var(--ring);
  --color-positive: var(--positive);
  --color-negative: var(--negative);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --color-chart-6: var(--chart-6);
  --shadow-overlay: var(--elev-overlay);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}

/* Escalas fixas: `static` garante que as vars saiam no :root mesmo quando só
   o CSS cru (não uma utilidade) as usa. */
@theme static {
  --text-2xs: .5625rem;
  --text-xs: .6875rem;
  --text-sm: .8125rem;
  --text-base: .875rem;
  --text-md: 1rem;
  --text-lg: 1.25rem;
  --text-xl: 1.625rem;
  --text-2xl: 2.25rem;

  --radius-sm: 6px;
  --radius-md: 9px;
  --radius-lg: 14px;
}

@layer base {
  html {
    -webkit-tap-highlight-color: transparent;
  }

  body {
    background: var(--background);
    color: var(--foreground);
    /* --font-sans mora em @theme inline e não é emitida como var; a fonte da
       Geist vem da própria next/font. */
    font-family: var(--font-geist-sans), ui-sans-serif, system-ui, "Segoe UI", sans-serif;
    font-size: var(--text-base);
    line-height: 1.55;
    overscroll-behavior-y: none; /* mata pull-to-refresh acidental no PWA */
  }

  @media (max-width: 767px) {
    body { font-size: var(--text-md); }
  }

  :where(a, button, [tabindex]):focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
    border-radius: var(--radius-sm);
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition: none !important; animation: none !important; }
  }
}

/* ── componentes ────────────────────────────────────────────────────────────
   Transplante literal da referência. Ficam na camada `components` de propósito:
   qualquer utilidade Tailwind no elemento ganha destas regras.               */
@layer components {
  /* dinheiro — a assinatura do sistema */
  .valor {
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1;
    letter-spacing: -.025em;
    white-space: nowrap;
  }
  .valor .sym {
    font-size: .54em; font-weight: 500; color: var(--muted-foreground);
    margin-right: .22em; letter-spacing: 0;
  }
  .valor .cts { font-size: .6em; font-weight: 500; opacity: .55; letter-spacing: 0; }

  /* ações */
  .btn {
    font: inherit; font-size: var(--text-sm); font-weight: 500;
    display: inline-flex; align-items: center; justify-content: center; gap: .4rem;
    border: 1px solid transparent; border-radius: var(--radius-sm);
    padding: .42rem .85rem; cursor: pointer;
    transition: background-color .12s, border-color .12s;
  }
  .btn:disabled { opacity: .5; cursor: default; }
  .btn-primary { background: var(--primary); color: var(--primary-foreground); }
  .btn-primary:hover:not(:disabled) { background: var(--primary-hover); }
  .btn-ghost { background: transparent; color: var(--foreground); border-color: var(--border); }
  .btn-ghost:hover:not(:disabled) { background: var(--muted); }
  .btn-danger { background: transparent; color: var(--negative); border-color: var(--border); }
  .btn-danger:hover:not(:disabled) { border-color: var(--negative); }

  /* campos */
  .field {
    font: inherit; font-size: var(--text-sm); width: 100%;
    background: var(--card); color: var(--foreground);
    border: 1px solid var(--border); border-radius: var(--radius-sm);
    padding: .42rem .6rem;
  }
  .field::placeholder { color: var(--muted-foreground); }

  /* estado */
  .chip {
    display: inline-block; font-size: var(--text-2xs); font-weight: 500;
    border-radius: 999px; padding: .16rem .55rem;
    background: var(--muted); color: var(--muted-foreground); border: 1px solid var(--border);
  }
  .chip-neg { color: var(--negative); border-color: currentColor; background: transparent; }
  .chip-pos { color: var(--positive); border-color: currentColor; background: transparent; }

  /* A única moldura do sistema — sem caixa dentro de caixa.
     Chama-se `bloco`, e não `block`, porque `block` é utilidade do Tailwind
     (display:block): as duas colidiriam em todo elemento que usasse a classe. */
  .bloco {
    border: 1px solid var(--border); border-radius: var(--radius-md);
    background: var(--card); padding: var(--block-p);
  }

  /* rótulo micro: 9px caixa-alta, o contraste de escala contra o número */
  .mlabel {
    font-size: var(--text-2xs); font-weight: 700; letter-spacing: .12em;
    text-transform: uppercase; color: var(--muted-foreground);
  }

  /* medidor de orçamento / caixinha */
  .meter { height: 5px; border-radius: 999px; background: var(--muted); overflow: hidden; }
  .meter > span { display: block; height: 100%; border-radius: 999px; background: var(--primary); }
  .meter.over > span { background: var(--negative); }
}
```

- [ ] **Step 6: Alinhar o theme-color com a paleta nova (4 pontos)**

Em `app/layout.tsx` linha 28: `themeColor: "#ffffff"` → `themeColor: "#FBFAF6"`.

Em `app/layout.tsx` linha 38, dentro de `themeInitScript`, trocar o par de cores:
```
el.setAttribute("content",d?"#0A0E17":"#FBFAF6");
```

Em `components/ThemeToggle.tsx` linha 13:
```ts
const THEME_COLOR = { light: "#FBFAF6", dark: "#0A0E17" };
```

Em `app/manifest.ts` linhas 9–10:
```ts
    background_color: "#FBFAF6",
    theme_color: "#FBFAF6",
```

- [ ] **Step 7: Rodar o teste do `<Valor>` e ver passar**

Run: `npx vitest run test/ui/valor.test.tsx`
Expected: PASS (8 testes).

- [ ] **Step 8: Gate completo**

Run, um por vez:
```
npm test
npx tsc --noEmit
npm run build
```
Expected: 240 + 8 testes passando; 0 erro de tipo; build ok.
(Se o build reclamar de `@theme static` como opção desconhecida, é sinal de Tailwind < 4.0 — não é o caso aqui, a v4.3.3 aceita; verificado.)

- [ ] **Step 9: Commit**

```bash
git add app/globals.css app/layout.tsx app/manifest.ts components/ThemeToggle.tsx components/Valor.tsx test/helpers/valorText.ts test/ui/valor.test.tsx
git commit -m "feat(fase7): sistema visual Cofre — tokens, escalas, classes de componente e <Valor>"
```

---

### Task 2: Shell responsivo — sidebar no desktop, `BottomNav` no celular

A mudança que sozinha conserta as 11 rotas de `(app)`: `main` com `max-w`, padding devolvido às rotas, sidebar com rótulos a partir de `lg`, e um único array de destinos alimentando Sidebar e hub `/mais`.

**Files:**
- Create: `lib/nav.ts`
- Create: `components/Sidebar.tsx`
- Create: `components/QuickAddButton.tsx`
- Create: `components/AppShell.tsx`
- Modify: `components/BottomNav.tsx` (tokens, `aria-current`, ocultar em `lg`)
- Modify: `app/(app)/layout.tsx:34-53`
- Modify: `app/(app)/mais/page.tsx` (passa a ler `lib/nav.ts`)
- Test: `test/ui/appShell.test.tsx`, `test/ui/bottomNav.test.tsx`, `test/ui/quickAddButton.test.tsx`
- Sem alteração esperada em: `test/ui/maisHub.test.tsx` (tem que continuar verde)

**Interfaces:**
- Consumes: `Valor` não é usado aqui; `SpaceOption` de `@/components/WorkspaceSwitcher`; `useQuickAdd` de `@/components/QuickAddContext`.
- Produces:
  ```ts
  // lib/nav.ts
  export type NavSecao = "principal" | "planejamento" | "rodape";
  export interface NavDestino { href: string; label: string; emoji: string; secao: NavSecao }
  export const NAV_DESTINOS: NavDestino[];        // 9 destinos, na ordem da sidebar
  export const HUB_DESTINOS: NavDestino[];        // os 6 que não estão na BottomNav
  export const SECAO_LABEL: Record<"principal" | "planejamento", string>;
  export function destinoAtivo(pathname: string, href: string): boolean;
  ```
  ```tsx
  // components/AppShell.tsx
  export function AppShell(props: { spaces: SpaceOption[]; activeId: string; children: React.ReactNode }): React.ReactElement;
  // components/Sidebar.tsx
  export function Sidebar(props: { spaces: SpaceOption[]; activeId: string }): React.ReactElement;
  // components/QuickAddButton.tsx
  export function QuickAddButton(props: { className?: string }): React.ReactElement;
  ```
- Contrato de acessibilidade (usado nos testes): sidebar é `<nav aria-label="Navegação principal">`, `BottomNav` é `<nav aria-label="Navegação rápida">`, item ativo em ambas leva `aria-current="page"`.

- [ ] **Step 1: Escrever os três testes novos (vermelhos)**

Criar `test/ui/bottomNav.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const pathname = { atual: "/dashboard" };
vi.mock("next/navigation", () => ({ usePathname: () => pathname.atual }));

import { QuickAddProvider } from "@/components/QuickAddContext";
import { BottomNav } from "@/components/BottomNav";

afterEach(() => cleanup());

function montar(rota: string) {
  pathname.atual = rota;
  return render(<QuickAddProvider><BottomNav /></QuickAddProvider>);
}

describe("BottomNav", () => {
  it("marca o destino ativo pela rota, inclusive em sub-rota", () => {
    montar("/contas/acc_1");
    expect(screen.getByRole("link", { name: "Contas" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Início" })).not.toHaveAttribute("aria-current");
  });

  it("/mais/perfil mantém 'Mais' ativo", () => {
    montar("/mais/perfil");
    expect(screen.getByRole("link", { name: "Mais" })).toHaveAttribute("aria-current", "page");
  });

  it("some a partir de lg — o contrato de breakpoint é a classe (jsdom não aplica CSS)", () => {
    montar("/dashboard");
    expect(screen.getByRole("navigation", { name: "Navegação rápida" })).toHaveClass("lg:hidden");
  });
});
```

Criar `test/ui/quickAddButton.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QuickAddProvider, useQuickAdd } from "@/components/QuickAddContext";
import { QuickAddButton } from "@/components/QuickAddButton";

afterEach(() => cleanup());

function Sonda() {
  const { open } = useQuickAdd();
  return <span data-testid="estado">{open ? "aberto" : "fechado"}</span>;
}

function montar() {
  return render(
    <QuickAddProvider>
      <QuickAddButton />
      <input aria-label="campo" />
      <Sonda />
    </QuickAddProvider>,
  );
}

describe("QuickAddButton", () => {
  it("o clique abre o quick-add", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: /Novo lançamento/ }));
    expect(screen.getByTestId("estado")).toHaveTextContent("aberto");
  });

  it("a tecla N abre o quick-add", () => {
    montar();
    fireEvent.keyDown(window, { key: "n" });
    expect(screen.getByTestId("estado")).toHaveTextContent("aberto");
  });

  it("N digitado dentro de um campo não abre nada", () => {
    montar();
    const campo = screen.getByLabelText("campo");
    campo.focus();
    fireEvent.keyDown(campo, { key: "n" });
    expect(screen.getByTestId("estado")).toHaveTextContent("fechado");
  });
});
```

Criar `test/ui/appShell.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("@/lib/actions/workspaces", () => ({ switchWorkspace: vi.fn(async () => {}) }));

import { QuickAddProvider } from "@/components/QuickAddContext";
import { AppShell } from "@/components/AppShell";

afterEach(() => cleanup());

const SPACES = [{ id: "ws_a", name: "Pessoal", kind: "PERSONAL" as const }];

function montar() {
  return render(
    <QuickAddProvider>
      <AppShell spaces={SPACES} activeId="ws_a"><p>conteúdo</p></AppShell>
    </QuickAddProvider>,
  );
}

describe("AppShell", () => {
  // jsdom não avalia media query, e a responsividade aqui é CSS puro (sem JS medindo
  // viewport, de propósito: JS custaria flash de hidratação). O contrato de breakpoint
  // é asseverado na classe que o codifica.
  it("a sidebar existe e só aparece a partir de lg", () => {
    montar();
    const sidebar = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(sidebar).toHaveClass("hidden");
    expect(sidebar).toHaveClass("lg:flex");
  });

  it("a BottomNav existe e some a partir de lg", () => {
    montar();
    expect(screen.getByRole("navigation", { name: "Navegação rápida" })).toHaveClass("lg:hidden");
  });

  it("o conteúdo é limitado em largura e centralizado", () => {
    montar();
    const main = screen.getByRole("main");
    expect(main).toHaveClass("mx-auto", "max-w-[1280px]");
    expect(main).toHaveTextContent("conteúdo");
  });

  it("a sidebar lista os 9 destinos e marca o ativo", () => {
    montar();
    const sidebar = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(sidebar.querySelectorAll("a")).toHaveLength(9);
    expect(screen.getAllByRole("link", { name: /Painel/ })[0]).toHaveAttribute("aria-current", "page");
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run test/ui/bottomNav.test.tsx test/ui/quickAddButton.test.tsx test/ui/appShell.test.tsx`
Expected: FAIL — imports não resolvidos (`@/components/AppShell`, `@/components/QuickAddButton`) e `aria-current` ausente na `BottomNav`.

- [ ] **Step 3: Criar a fonte única de destinos**

Criar `lib/nav.ts`:

```ts
export type NavSecao = "principal" | "planejamento" | "rodape";

export interface NavDestino {
  href: string;
  label: string;
  emoji: string;
  secao: NavSecao;
}

/**
 * Fonte única dos destinos navegáveis. A Sidebar (desktop) mostra os 9; o hub
 * /mais mostra os 6 que não cabem na BottomNav. Mexer aqui muda os dois — que é
 * exatamente o ponto: eles divergiam.
 */
export const NAV_DESTINOS: NavDestino[] = [
  { href: "/dashboard", label: "Painel", emoji: "📊", secao: "principal" },
  { href: "/lancamentos", label: "Lançamentos", emoji: "🧾", secao: "principal" },
  { href: "/contas", label: "Contas", emoji: "💳", secao: "principal" },
  { href: "/mais/orcamento", label: "Orçamento", emoji: "🎯", secao: "planejamento" },
  { href: "/mais/caixinhas", label: "Caixinhas", emoji: "🐷", secao: "planejamento" },
  { href: "/mais/recorrencias", label: "Recorrências", emoji: "🔁", secao: "planejamento" },
  { href: "/mais/categorias", label: "Categorias", emoji: "🏷️", secao: "planejamento" },
  { href: "/mais/espacos", label: "Espaços", emoji: "🏢", secao: "rodape" },
  { href: "/mais/perfil", label: "Perfil", emoji: "👤", secao: "rodape" },
];

export const SECAO_LABEL: Record<"principal" | "planejamento", string> = {
  principal: "Principal",
  planejamento: "Planejamento",
};

/** O hub /mais existe só no celular: lista o que a BottomNav não alcança. */
export const HUB_DESTINOS = NAV_DESTINOS.filter((d) => d.secao !== "principal");

export function destinoAtivo(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}
```

- [ ] **Step 4: Criar a Sidebar**

Criar `components/Sidebar.tsx`:

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_DESTINOS, SECAO_LABEL, destinoAtivo, type NavDestino } from "@/lib/nav";
import { WorkspaceSwitcher, type SpaceOption } from "@/components/WorkspaceSwitcher";

function Item({ destino, ativo }: { destino: NavDestino; ativo: boolean }) {
  return (
    <Link
      href={destino.href}
      aria-current={ativo ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-sm ${
        ativo
          ? "bg-primary font-medium text-primary-foreground"
          : "text-foreground hover:bg-card"
      }`}
    >
      <span aria-hidden="true" className="w-4 shrink-0 text-center leading-none">{destino.emoji}</span>
      <span className="truncate">{destino.label}</span>
    </Link>
  );
}

export function Sidebar({ spaces, activeId }: { spaces: SpaceOption[]; activeId: string }) {
  const pathname = usePathname();
  const grupo = (secao: NavDestino["secao"]) => NAV_DESTINOS.filter((d) => d.secao === secao);

  return (
    <nav
      aria-label="Navegação principal"
      className="hidden w-60 shrink-0 flex-col gap-4 border-r border-border bg-muted p-3 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:self-start lg:overflow-y-auto"
    >
      <div className="border-b border-border pb-3">
        <WorkspaceSwitcher spaces={spaces} activeId={activeId} />
      </div>

      <div>
        <p className="mlabel mb-1.5 px-2.5">{SECAO_LABEL.principal}</p>
        <div className="flex flex-col gap-px">
          {grupo("principal").map((d) => (
            <Item key={d.href} destino={d} ativo={destinoAtivo(pathname, d.href)} />
          ))}
        </div>
      </div>

      <div>
        <p className="mlabel mb-1.5 px-2.5">{SECAO_LABEL.planejamento}</p>
        <div className="flex flex-col gap-px">
          {grupo("planejamento").map((d) => (
            <Item key={d.href} destino={d} ativo={destinoAtivo(pathname, d.href)} />
          ))}
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-px border-t border-border pt-3">
        {grupo("rodape").map((d) => (
          <Item key={d.href} destino={d} ativo={destinoAtivo(pathname, d.href)} />
        ))}
      </div>
    </nav>
  );
}
```

- [ ] **Step 5: Criar o botão de quick-add do desktop**

Criar `components/QuickAddButton.tsx`:

```tsx
"use client";

import { useEffect, useRef } from "react";
import { useQuickAdd } from "@/components/QuickAddContext";

/**
 * No desktop o quick-add é botão primário no cabeçalho (o FAB flutuante fica só
 * no celular, na BottomNav). Atalho: N — ignorado enquanto se digita.
 */
export function QuickAddButton({ className }: { className?: string }) {
  const { openQuickAdd } = useQuickAdd();
  const abrir = useRef(openQuickAdd);
  abrir.current = openQuickAdd;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo && (alvo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName))) return;
      e.preventDefault();
      abrir.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <button
      type="button"
      onClick={openQuickAdd}
      aria-keyshortcuts="N"
      className={`btn btn-primary ${className ?? ""}`}
    >
      + Novo lançamento
      <kbd aria-hidden="true" className="rounded-sm border border-current px-1 text-2xs opacity-70">N</kbd>
    </button>
  );
}
```

- [ ] **Step 6: Criar o `AppShell`**

Criar `components/AppShell.tsx`:

```tsx
import type { ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";
import { BottomNav } from "@/components/BottomNav";
import { QuickAddButton } from "@/components/QuickAddButton";
import { OfflineBanner } from "@/components/OfflineBanner";
import { WorkspaceSwitcher, type SpaceOption } from "@/components/WorkspaceSwitcher";

/**
 * A grade do app. Apresentacional de propósito: o layout servidor busca os dados
 * e passa pra cá, e este componente é renderizável em jsdom.
 *
 * O WorkspaceSwitcher aparece duas vezes no DOM (header do celular e topo da
 * sidebar) — um dos dois está sempre em display:none. Trocar de container por
 * breakpoint não dá para fazer sem duplicar o nó.
 */
export function AppShell({
  spaces,
  activeId,
  children,
}: {
  spaces: SpaceOption[];
  activeId: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <OfflineBanner />

      <div className="flex flex-1 flex-col lg:flex-row">
        <Sidebar spaces={spaces} activeId={activeId} />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex select-none items-center gap-2 border-b border-border p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] lg:hidden">
            <WorkspaceSwitcher spaces={spaces} activeId={activeId} />
          </header>

          <div className="hidden items-center justify-end border-b border-border px-6 py-2.5 lg:flex">
            <QuickAddButton />
          </div>

          <main className="mx-auto w-full max-w-[1280px] flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
            {children}
          </main>
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
```

- [ ] **Step 7: Ajustar a `BottomNav` (tokens + `aria-current` + `lg:hidden`)**

Em `components/BottomNav.tsx`, três edições cirúrgicas — a estrutura (5 slots com FAB central) fica.

Substituir o corpo de `renderNavItem` (linhas 75–90) por:

```tsx
  const renderNavItem = (item: NavItem) => {
    const active = isActive(item.href);
    const Icon = ICON_MAP[item.href];
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex flex-col items-center justify-center gap-0.5 py-2 text-2xs font-medium transition-colors ${
          active ? "text-primary" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        {Icon && <Icon />}
        <span>{item.label}</span>
      </Link>
    );
  };
```

Substituir a abertura do `<nav>` (linha 93) por:

```tsx
    <nav
      aria-label="Navegação rápida"
      className="fixed bottom-0 left-0 right-0 z-50 flex h-[calc(4rem+env(safe-area-inset-bottom))] select-none items-stretch border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
```

Substituir a classe do FAB (linha 106) por:

```tsx
          className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-overlay transition-transform hover:bg-primary-hover active:scale-95"
```

- [ ] **Step 8: Trocar o layout de `(app)` pelo `AppShell`**

Em `app/(app)/layout.tsx`, substituir o `return` (linhas 34–53) por:

```tsx
  return (
    <Providers>
      <QuickAddProvider>
        <AppShell spaces={spaces} activeId={ctx.workspaceId}>
          {children}
        </AppShell>
        <QuickAddSheet
          workspaceId={ctx.workspaceId}
          accounts={accounts}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
        />
      </QuickAddProvider>
    </Providers>
  );
```

E ajustar os imports do topo: remover `BottomNav`, `WorkspaceSwitcher` e `OfflineBanner` (agora vivem dentro do `AppShell`) e adicionar `import { AppShell } from "@/components/AppShell";`.

> O `p-4` do `main` sumiu de propósito: o padding passa a ser de cada rota (`p-4 lg:p-6`), o que elimina o padding duplicado do painel. As Tasks 5–9 aplicam isso rota a rota.

- [ ] **Step 9: Fazer o hub `/mais` ler a fonte única**

Substituir `app/(app)/mais/page.tsx` inteiro por:

```tsx
import Link from "next/link";
import { HUB_DESTINOS } from "@/lib/nav";

export default function MaisPage() {
  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Mais</h1>
      <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
        {HUB_DESTINOS.map((d) => (
          <li key={d.href}>
            <Link href={d.href} className="flex min-h-11 items-center gap-3 px-4 py-3">
              <span aria-hidden="true" className="text-md">{d.emoji}</span>
              <span className="flex-1 text-sm font-medium text-foreground">{d.label}</span>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-muted-foreground" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

> `HUB_DESTINOS` rende exatamente os 6 rótulos que `test/ui/maisHub.test.tsx` exige (Espaços, Categorias, Orçamento, Recorrências, Caixinhas, Perfil) — só a ordem muda, e aquele teste não checa ordem.

- [ ] **Step 10: Rodar os testes novos e ver passar**

Run: `npx vitest run test/ui/bottomNav.test.tsx test/ui/quickAddButton.test.tsx test/ui/appShell.test.tsx test/ui/maisHub.test.tsx`
Expected: PASS nos quatro arquivos.

- [ ] **Step 11: Gate completo**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Expected: 0 erro nos três.

- [ ] **Step 12: Commit**

```bash
git add lib/nav.ts components/AppShell.tsx components/Sidebar.tsx components/QuickAddButton.tsx components/BottomNav.tsx "app/(app)/layout.tsx" "app/(app)/mais/page.tsx" test/ui/appShell.test.tsx test/ui/bottomNav.test.tsx test/ui/quickAddButton.test.tsx
git commit -m "feat(fase7): shell responsivo — sidebar no desktop, BottomNav no celular, main com max-w"
```

---

### Task 3: Sweep mecânico — 10 componentes sem reestruturação + auditoria do âmbar

Troca de cor cravada por token nos componentes que **só** mudam de cor. Os que também mudam de estrutura ficam com a task da rota deles (5–10). Aqui também morre o `--warning`: cada uso de âmbar é classificado como neutro ou negativo.

**Files:**
- Modify: `components/AccountFormSheet.tsx`, `components/QuickAddSheet.tsx`, `components/ConfirmBanner.tsx`, `components/ConfirmDialog.tsx`, `components/InvoicePayButton.tsx`, `components/NovaContaButton.tsx`, `components/Numpad.tsx`, `components/OfflineBanner.tsx`, `components/WorkspaceSwitcher.tsx`, `components/PlaceholderCard.tsx`
- Test: nenhum novo. `test/ui/accountFormSheet.test.tsx`, `test/ui/quickadd.test.tsx`, `test/ui/confirm-banner.test.tsx`, `test/ui/confirmDialog.test.tsx`, `test/ui/invoicePayButton.test.tsx`, `test/ui/offlineBanner.test.tsx` e `test/ui/workspaceSwitcher.test.tsx` **têm que continuar verdes sem edição** — nenhum papel, rótulo ou texto de controle muda nesta task.

**Interfaces:**
- Consumes: as classes de componente da Task 1 (`.btn`, `.field`, `.chip`, `.bloco`, `.mlabel`) e os tokens (`bg-primary`, `text-negative`, `bg-[var(--scrim)]`, `shadow-overlay`).
- Produces: uma única adição de API — `ConfirmDialog` ganha a prop opcional `destrutivo?: boolean` (Step 3), consumida pelo `ArchiveButton`. Contrato: **nenhuma classe de paleta Tailwind sobra nestes 10 arquivos.**

**Tabela de substituição** (busca literal → troca; vale para os 10 arquivos desta task):

| De | Para | Por quê |
|---|---|---|
| `rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500` (com ou sem `w-full` antes) | `field` | o `.field` já traz borda, raio, fundo e placeholder; o foco vem do `:focus-visible` global |
| `rounded-lg border border-border py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500` (com `w-full`) | `field pl-9` | idem, preservando o recuo do prefixo `R$` |
| `rounded-lg border border-border px-2 py-1 text-sm` / `... px-2 py-1.5 text-sm ...` | `field` | idem |
| `bg-red-50 px-4 py-3 text-sm text-red-700` / `bg-red-50 px-3 py-2 text-sm text-red-700` | `border border-negative px-4 py-3 text-sm text-negative` (ajustar o padding ao original) | erro sem fundo colorido: fio + texto no token |
| `text-red-700` \| `text-red-600` \| `text-red-500` \| `text-red-400` | `text-negative` | dinheiro/erro passam a ter **uma** cor |
| `text-emerald-600` \| `text-green-600` \| `text-emerald-700` | `text-positive` | idem |
| `bg-blue-600 … text-white` (botão) + `hover:bg-blue-700` | `btn btn-primary` (mantendo só as classes de tamanho/largura originais, ex. `w-full py-3`) | ação primária vira latão |
| `text-blue-600 underline hover:text-blue-800` \| `text-blue-600` | `text-primary underline` \| `text-primary` | link |
| `focus:ring-2 focus:ring-blue-500` / `focus:ring-blue-500` | *(remover)* | o anel de foco é global, com `--ring` |
| `bg-black/40` | `bg-[var(--scrim)]` | scrim tokenizado |
| `shadow-lg` \| `shadow-xl` em sheet/dialog/popover | `shadow-overlay` | só o que flutua de verdade tem sombra |
| `shadow-sm` em card/bloco estático | *(remover)* | agrupamento é por fio e espaço |
| `rounded-xl` \| `rounded-2xl` | `rounded-md` \| `rounded-lg` | escala de raio nova (6/9/14px) |
| `text-[10px]` | `text-2xs` | 9px caixa-alta é o rótulo micro do sistema |

**Auditoria do âmbar — as 16 ocorrências, uma a uma.** As 6 desta task:

| Arquivo:linha | Uso hoje | Classificação | Troca |
|---|---|---|---|
| `ConfirmBanner.tsx:45` | moldura do banner "A confirmar" | **neutro** (é tarefa, não erro) | `bloco` (borda `--border`, fundo `--card`) |
| `ConfirmBanner.tsx:47` | `text-amber-800` no título | **neutro** | `text-sm font-semibold text-foreground` |
| `ConfirmBanner.tsx:48` | `text-amber-700` no "fechar/ver" | **neutro** | `text-xs text-muted-foreground` |
| `ConfirmBanner.tsx:72` | `bg-amber-600` no botão Confirmar | **ação** | `btn btn-primary text-2xs` |
| `InvoicePayButton.tsx:56` | `bg-amber-600` em "Pagar fatura" | **ação** | `btn btn-primary` |
| `OfflineBanner.tsx:18` | `bg-amber-600 text-white` | **neutro informativo** | `border-b border-border bg-muted text-muted-foreground` |
| `QuickAddSheet.tsx:312` | `text-amber-600` "Agendado…" | **neutro informativo** | `text-muted-foreground` |
| `WorkspaceSwitcher.tsx:17` | `bg-amber-600` no avatar BUSINESS | **identidade** | quadradinho decorativo por `kind` (Step 5) |

(As outras 8 estão em arquivos das Tasks 5, 6 e 8 e são classificadas lá.)

- [ ] **Step 1: Aplicar a tabela nos formulários e sheets**

Em `components/AccountFormSheet.tsx` (linhas 147, 160, 162, 172, 178, 194, 198, 215, 219, 235, 237, 251, 253, 262, 302) e `components/QuickAddSheet.tsx` (linhas 189, 200, 312, 317), aplicar a tabela acima. Além dela, dois casos próprios:

- `QuickAddSheet.tsx:187-205` — o par Despesa/Receita deixa de ser bloco de cor cheia e passa a marcar por token:
  ```tsx
              className={`flex-1 rounded-md py-2 text-sm font-semibold transition-colors ${
                type === "EXPENSE"
                  ? "bg-negative text-background"
                  : "bg-muted text-muted-foreground"
              }`}
  ```
  e, no botão Receita, `type === "INCOME" ? "bg-positive text-background" : "bg-muted text-muted-foreground"`.
- `AccountFormSheet.tsx:262` — o botão de salvar vira `btn btn-primary mt-2 w-full py-3` (largura e respiro continuam; cor e raio vêm da classe).

- [ ] **Step 2: `ConfirmBanner` — de âmbar para bloco neutro**

Em `components/ConfirmBanner.tsx`, substituir a linha 45 e as 47–48 e a 72:

```tsx
    <div className="bloco">
      <button type="button" onClick={() => setOpenSheet((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-sm font-semibold text-foreground">A confirmar ({items.length})</span>
        <span className="text-xs text-muted-foreground">{openSheet ? "fechar" : "ver"}</span>
      </button>
```

> O `⚠` sai junto com o âmbar: alerta em amarelo colidiria com "isso é clicável". `test/ui/confirm-banner.test.tsx:22` casa com `/A confirmar/`, então continua verde.

Linha 51 (`text-red-700`) → `text-negative`. Linha 56 (`rounded-lg bg-card px-3 py-2`) → `rounded-sm bg-muted px-3 py-2`. Linha 63 (input) → `field w-24`. Linha 70 → `<Valor cents={it.amountCents} variante="tab" />` importando `Valor` de `@/components/Valor`. Linha 72:

```tsx
              <button type="button" disabled={busyId === it.id} onClick={() => confirm(it)} className="btn btn-primary shrink-0 text-2xs">
```

- [ ] **Step 3: `ConfirmDialog`, `NovaContaButton`, `InvoicePayButton`, `Numpad`, `PlaceholderCard`**

`components/ConfirmDialog.tsx`: linha 17 `bg-black/40` → `bg-[var(--scrim)]`; linha 22 `rounded-2xl bg-card p-5 shadow-xl` → `rounded-lg border border-border bg-card p-5 shadow-overlay`; linha 30 → `btn btn-ghost flex-1 py-2.5`.

E o botão de confirmar (linha 38) ganha tratamento por significado — é aqui que morre a dívida "botão azul em ação destrutiva", porque este dialog confirma tanto "Pagar fatura" (ação) quanto "Arquivar conta" (destrutivo). Adicionar a prop opcional à interface (linhas 3–11):

```tsx
interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  busy?: boolean;
  /** Confirmação destrutiva não usa a cor de ação — sinalizaria o oposto do que faz. */
  destrutivo?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}
```

e o botão:

```tsx
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`btn flex-1 py-2.5 ${destrutivo ? "btn-danger" : "btn-primary"}`}
          >
            {busy ? "…" : confirmLabel}
          </button>
```

(lembrar de desestruturar `destrutivo` na assinatura, linha 13). Em seguida, no `ArchiveButton` de `components/AccountFormSheet.tsx` (linha 311), passar `destrutivo` ao `<ConfirmDialog>`. O `InvoicePayButton` **não** passa: pagar fatura é ação, não destruição. `test/ui/confirmDialog.test.tsx` não quebra — a prop é opcional e o default é o comportamento de hoje.

`components/NovaContaButton.tsx`: linha 14 → `className="btn btn-primary"`.

`components/InvoicePayButton.tsx`: linha 48 → `field w-auto`; linha 56 → `btn btn-primary`; linha 60 `text-red-600` → `text-negative`.

`components/Numpad.tsx`: linha 23 `btnClass` → `"flex h-14 items-center justify-center rounded-md bg-muted text-lg font-semibold select-none active:bg-border"`; linha 27 → `<div className="py-3 text-center"><Valor cents={displayCents} variante="hero" /></div>` (importar `Valor`).

`components/PlaceholderCard.tsx`: `rounded-xl border border-dashed border-border bg-muted p-4 text-center shadow-sm` → `rounded-md border border-dashed border-border bg-muted p-4 text-center`.

- [ ] **Step 4: `OfflineBanner` neutro**

Em `components/OfflineBanner.tsx` linha 18:

```tsx
    <div aria-live="polite" className="border-b border-border bg-muted px-3 py-1.5 text-center text-xs font-medium text-muted-foreground pt-[env(safe-area-inset-top)]">
```

> Texto idêntico — `test/ui/offlineBanner.test.tsx:26` continua verde.

- [ ] **Step 5: `WorkspaceSwitcher` — cor por `kind` em token, sem texto sobre cor**

Em `components/WorkspaceSwitcher.tsx`, trocar o mapa (linhas 14–19) e os dois avatares (76 e 93). O avatar deixa de ser letra sobre cor cheia (o latão não alcança 4,5:1 com branco) e vira quadradinho decorativo, como na referência:

```tsx
// cor por kind, decorativa (aria-hidden) — o nome ao lado é quem carrega a informação
const KIND_COR: Record<WorkspaceKind, string> = {
  PERSONAL: "var(--chart-2)",
  BUSINESS: "var(--chart-1)",
  OTHER: "var(--chart-6)",
};
```

No gatilho (linha 74–79):

```tsx
        className="flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-card"
      >
        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: KIND_COR[active.kind] }} />
        <span className="max-w-40 truncate text-sm font-semibold text-foreground">{active.name}</span>
```

No popover (linhas 84 e 91–95):

```tsx
        <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-md border border-border bg-card p-1 shadow-overlay">
```
```tsx
              className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
            >
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: KIND_COR[s.kind] }} />
```

E a linha 104 → `className="block rounded-sm px-2 py-2 text-sm text-muted-foreground hover:bg-muted"`.

> `test/ui/workspaceSwitcher.test.tsx` consulta por `getByRole("button", { name: /Pessoal/ })` e `getByLabelText("ativo")` — ambos sobrevivem, porque o quadradinho é `aria-hidden`.

- [ ] **Step 6: Varredura de cor nos 10 arquivos**

Run:
```bash
grep -rEn '(text|bg|border|ring|from|to|via|divide|fill|stroke)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}' components/AccountFormSheet.tsx components/QuickAddSheet.tsx components/ConfirmBanner.tsx components/ConfirmDialog.tsx components/InvoicePayButton.tsx components/NovaContaButton.tsx components/Numpad.tsx components/OfflineBanner.tsx components/WorkspaceSwitcher.tsx components/PlaceholderCard.tsx
```
Expected: nenhuma linha.

- [ ] **Step 7: Gate completo**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Expected: 0 erro; nenhum teste de UI editado.

- [ ] **Step 8: Commit**

```bash
git add components/
git commit -m "refactor(fase7): sweep de cor nos componentes sem reestruturacao + fim do ambar"
```

---

### Task 4: Gráficos — a rampa `--chart-*` nos três Recharts

Hoje os três leem `var(--card)`/`var(--border)` mas pintam a série com hex cravado (`#2563eb`, `#bfdbfe`, `#3b82f6`, e um `FALLBACK` de 8 cores no donut). Passam a ler a rampa, que tem luminosidade alternada de propósito.

**Files:**
- Modify: `components/ProjectionChart.tsx:15-30`
- Modify: `components/CategoryDonut.tsx:9,22-88`
- Modify: `components/CategoryOverTimeCard.tsx:25-55`
- Test: `test/ui/categoryDonut.test.tsx` continua verde sem edição (consulta por papel e nome).

**Interfaces:**
- Consumes: tokens `--chart-1`…`--chart-6` da Task 1; classes `.bloco`, `.mlabel`, `.field`.
- Produces: `components/CategoryDonut.tsx` passa a exportar
  ```ts
  export const RAMPA_GRAFICO: readonly string[]; // ["var(--chart-1)", … "var(--chart-5)"]
  export const COR_SEM_CATEGORIA: string;        // "var(--chart-6)"
  ```
  para quem mais precisar da mesma ordem de cores.

> **Decisão registrada:** a fatia passa a ser pintada pela rampa, **não** pelo `color` da categoria vinda do banco. A rampa garante 1,81:1 no pior par vizinho; as cores semeadas em `lib/seed/defaultCategories.ts` não garantem nada e são de outra paleta. O `color` do banco continua existindo e continua sendo mostrado onde é identidade escolhida pelo usuário (bolinha da categoria no extrato, swatch do `CategoryManager`).

- [ ] **Step 1: `ProjectionChart` na rampa**

Substituir `components/ProjectionChart.tsx` linhas 14–30 por:

```tsx
  return (
    <div className="bloco h-52 w-full">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-foreground">Projeção</h3>
        <span className="mlabel">12 meses</span>
      </div>
      <ResponsiveContainer width="100%" height="80%">
        <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} interval={1} stroke="var(--border)" />
          <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={48} stroke="var(--border)" />
          <Tooltip
            formatter={(v) => `R$ ${Number(v).toFixed(2)}`}
            contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", color: "var(--foreground)" }}
            itemStyle={{ color: "var(--foreground)" }}
          />
          <Area type="monotone" dataKey="reais" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.22} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
```

> `fillOpacity` no lugar do azul-claro cravado: um só token serve os dois temas.

- [ ] **Step 2: `CategoryDonut` na rampa, com `--chart-6` reservado**

Em `components/CategoryDonut.tsx`, substituir a linha 9 por:

```tsx
export const RAMPA_GRAFICO = [
  "var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)",
] as const;
/** O último tom é reservado para "Sem categoria" — nunca entra no rodízio. */
export const COR_SEM_CATEGORIA = "var(--chart-6)";

function corDaFatia(categoryId: string | null, i: number): string {
  return categoryId ? RAMPA_GRAFICO[i % RAMPA_GRAFICO.length] : COR_SEM_CATEGORIA;
}
```

Substituir o vazio (linhas 22–28) por:

```tsx
  if (rows.length === 0) {
    return <div className="bloco text-center text-sm text-muted-foreground">Sem gastos neste mês.</div>;
  }
```

Substituir o `data` (linhas 35–40) e o corpo (43–46, 76) por:

```tsx
  const data = rows.map((r, i) => ({
    name: r.name,
    value: r.totalCents,
    categoryId: r.categoryId,
    fill: corDaFatia(r.categoryId, i),
  }));

  return (
    <div className="bloco">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Gastos por categoria</h3>
```

e, na bolinha da legenda (linha 76):

```tsx
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: corDaFatia(r.categoryId, i) }} />
```

Trocar também o `borderRadius: "0.5rem"` do `contentStyle` (linha 60) por `"var(--radius-sm)"` e o `tabular-nums text-muted-foreground` da linha 80 por `<Valor cents={r.totalCents} variante="tab" className="text-muted-foreground" />` (importar `Valor`).

- [ ] **Step 3: `CategoryOverTimeCard` na rampa**

Em `components/CategoryOverTimeCard.tsx`, substituir as linhas 25–37 e a 51:

```tsx
    <div className="bloco">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Categoria no tempo</h3>
        {categories.length > 0 && (
          <select
            aria-label="Categoria"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="field w-auto text-xs"
          >
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>
```
```tsx
            <Bar dataKey="valor" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
```

E o `borderRadius: "0.5rem"` do `contentStyle` (linha 48) → `"var(--radius-sm)"`.

- [ ] **Step 4: Gate completo**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Expected: 0 erro; `test/ui/categoryDonut.test.tsx` verde sem edição.

- [ ] **Step 5: Commit**

```bash
git add components/ProjectionChart.tsx components/CategoryDonut.tsx components/CategoryOverTimeCard.tsx
git commit -m "refactor(fase7): graficos leem a rampa --chart-* nos dois temas"
```

---

### Task 5: Painel — grade com seções nomeadas e a faixa de indicadores

A coluna única de 8 cards vira grade em três seções. O `BalanceCard` deixa de ser card de gradiente azul e vira faixa de 3 indicadores separados por fio. Some o `px-4 py-4` duplicado.

**Files:**
- Create: `components/SectionRule.tsx`
- Modify: `components/BalanceCard.tsx` (reescrito)
- Modify: `components/CashflowCard.tsx` (reescrito)
- Modify: `components/UpcomingCard.tsx:8-26`
- Modify: `components/UpcomingInvoicesCard.tsx:8-25`
- Modify: `components/BudgetVsActualCard.tsx:7-39`
- Modify: `app/(app)/dashboard/page.tsx:38-54`
- Test: nenhum novo (restyle). Nenhum teste existente cobre estes 6 componentes.

**Interfaces:**
- Consumes: `Valor` (Task 1), `.bloco`/`.mlabel`/`.meter`/`.chip` (Task 1), `summarizeBudgetRow` de `@/lib/domain/budget` (não muda).
- Produces:
  ```tsx
  // components/SectionRule.tsx
  export function SectionRule({ children }: { children: React.ReactNode }): React.ReactElement;
  ```
  Renderiza `<h2 class="mlabel">` + fio — dá ao painel a hierarquia de heading que hoje não existe.
- Props de `BalanceCard`, `CashflowCard`, `UpcomingCard`, `UpcomingInvoicesCard` e `BudgetVsActualCard` **não mudam** — a page continua passando o mesmo.

**Auditoria do âmbar (2 desta task):**

| Arquivo:linha | Uso hoje | Classificação | Troca |
|---|---|---|---|
| `BudgetVsActualCard.tsx:24` | `bg-amber-500` quando `status === "warn"` | **neutro** (projeção, não fato) | medidor segue `--primary`; só `over` vira `--negative` |
| `BudgetVsActualCard.tsx:29` | `text-amber-600` no aviso | **neutro / negativo** | `warn` → `.chip`; `over` → `.chip chip-neg` |

- [ ] **Step 1: Criar o `SectionRule`**

Criar `components/SectionRule.tsx`:

```tsx
import type { ReactNode } from "react";

/** Título de seção: rótulo micro + fio até a borda. Agrupa por espaço, sem moldura. */
export function SectionRule({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3.5 flex items-center gap-3">
      <h2 className="mlabel">{children}</h2>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </div>
  );
}
```

- [ ] **Step 2: `BalanceCard` vira faixa de indicadores**

Substituir `components/BalanceCard.tsx` inteiro por:

```tsx
import { Valor } from "@/components/Valor";

interface BalanceCardProps {
  consolidado: number;
  disponivel: number;
  previstoFimMes: number;
}

/**
 * Faixa, não card: sem moldura, sem gradiente. Fio vertical separa os três
 * indicadores a partir de sm; o contraste é de escala (rótulo 9px × número 36px).
 */
export function BalanceCard({ consolidado, disponivel, previstoFimMes }: BalanceCardProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1.5fr_1fr_1fr] sm:gap-0">
      <div>
        <span className="mlabel mb-1.5 block">Disponível</span>
        <Valor cents={disponivel} variante="hero" />
        <p className="mt-1 text-xs text-muted-foreground">após faturas e caixinhas</p>
      </div>
      <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
        <span className="mlabel mb-1.5 block">Consolidado</span>
        <Valor cents={consolidado} variante="kpi" />
      </div>
      <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
        <span className="mlabel mb-1.5 block">Previsto fim do mês</span>
        <Valor cents={previstoFimMes} variante="kpi" tom="auto" />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: `CashflowCard` — entradas e saídas no eixo frio/quente**

Substituir `components/CashflowCard.tsx` inteiro por:

```tsx
import { Valor } from "@/components/Valor";

export function CashflowCard({ receita, despesa }: { receita: number; despesa: number }) {
  const saldo = receita - despesa;
  const pct = receita > 0 ? Math.min(100, Math.round((despesa / receita) * 100)) : 0;
  return (
    <div className="bloco">
      <h3 className="mb-3 text-sm font-semibold text-foreground">Entradas e saídas</h3>
      <div className="flex gap-6">
        <div>
          <span className="mlabel mb-1 block">Entrada</span>
          <Valor cents={receita} variante="kpi" sinal="sempre" tom="auto" />
        </div>
        <div>
          <span className="mlabel mb-1 block">Saída</span>
          <Valor cents={-despesa} variante="kpi" sinal="sempre" tom="auto" />
        </div>
      </div>
      <div className="meter mt-3">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Saldo do mês <Valor cents={saldo} variante="tab" sinal="sempre" /> · {pct}% da receita consumida
      </p>
    </div>
  );
}
```

- [ ] **Step 4: `UpcomingCard` e `UpcomingInvoicesCard` — linhas por fio**

Substituir o corpo de `components/UpcomingCard.tsx` (linhas 7–27) por:

```tsx
export function UpcomingCard({ items }: { items: Item[] }) {
  return (
    <div className="bloco">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Lançamentos futuros</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada a vencer nos próximos 30 dias.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between gap-2 py-[var(--row-y)] text-sm">
              <span className="truncate text-muted-foreground">{DAY.format(it.date)} · {it.description ?? "Lançamento"}</span>
              <Valor
                cents={it.type === "INCOME" ? it.amountCents : -it.amountCents}
                variante="tab"
                sinal="sempre"
                tom="auto"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```
(importar `Valor` no topo e remover o import de `formatCents`, que deixa de ser usado)

Substituir o corpo de `components/UpcomingInvoicesCard.tsx` (linhas 7–25) por:

```tsx
export function UpcomingInvoicesCard({ items }: { items: Item[] }) {
  return (
    <div className="bloco">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Faturas</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura a vencer.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between gap-2 py-[var(--row-y)] text-sm">
              <span className="truncate text-muted-foreground">{DAY.format(it.dueDate)} · {it.cardName} ({it.month})</span>
              <Valor cents={-it.totalCents} variante="tab" sinal="sempre" tom="auto" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```
(mesma troca de imports)

- [ ] **Step 5: `BudgetVsActualCard` — medidor no sistema, sem âmbar**

Substituir `components/BudgetVsActualCard.tsx` linhas 5–39 por:

```tsx
export function BudgetVsActualCard({ rows }: { rows: BudgetRow[] }) {
  const budgeted = rows.filter((r) => r.orcadoCents > 0);
  return (
    <div className="bloco">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Orçado × gasto</h3>
      {budgeted.length === 0 ? (
        <p className="text-sm text-muted-foreground">Defina orçamentos em Mais → Orçamento.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {budgeted.map((r) => {
            const s = summarizeBudgetRow(r);
            return (
              <li key={r.categoryId}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-foreground">
                    {r.icon ? `${r.icon} ` : ""}{r.name}
                    {s.status === "over" && <span className="chip chip-neg ml-1.5">Estourado</span>}
                    {s.status === "warn" && <span className="chip ml-1.5">Projeção acima</span>}
                  </span>
                  <span className={`valor font-mono text-sm font-medium ${s.status === "over" ? "text-negative" : ""}`}>
                    {formatCents(r.realizadoCents)} / {formatCents(r.orcadoCents)}
                  </span>
                </div>
                <div className={`meter ${s.status === "over" ? "over" : ""}`}>
                  <span style={{ width: `${s.pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
```

> Aqui o par "realizado / orçado" fica em texto puro dentro de `.valor` (mono, tabular), porque são **dois** números numa string — quebrar cada um em `<Valor>` só encheria o DOM. O `<Valor>` é para o número que carrega a leitura.

- [ ] **Step 6: A grade do painel**

Substituir `app/(app)/dashboard/page.tsx` linhas 38–54 por:

```tsx
  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Painel</h1>

      <ConfirmBanner items={pending} />

      <BalanceCard consolidado={balance.consolidado} disponivel={balance.disponivel} previstoFimMes={balance.previstoFimMes} />

      <section>
        <SectionRule>Fluxo</SectionRule>
        <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
          <ProjectionChart points={projection} />
          <CashflowCard receita={cashflow.receita} despesa={cashflow.despesa} />
        </div>
      </section>

      <section>
        <SectionRule>Para onde vai o dinheiro</SectionRule>
        <div className="grid gap-3 md:grid-cols-3">
          <CategoryDonut rows={spend} />
          <BudgetVsActualCard rows={budgetRows} />
          <CategoryOverTimeCard points={categoryMonthly} />
        </div>
      </section>

      <section>
        <SectionRule>A vencer</SectionRule>
        <div className="grid gap-3 md:grid-cols-2">
          <UpcomingCard items={upcoming} />
          <UpcomingInvoicesCard items={upcomingInvoices} />
        </div>
      </section>
    </div>
  );
```

E adicionar `import { SectionRule } from "@/components/SectionRule";` aos imports do topo.

> No celular as três grades caem para uma coluna sozinhas (são `md:`), e a ordem dos cards é a mesma nos dois tamanhos.

- [ ] **Step 7: Gate completo + varredura**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Depois:
```bash
grep -rEn '(text|bg|border)-(red|amber|emerald|green|blue)-[0-9]{2,3}' components/BalanceCard.tsx components/CashflowCard.tsx components/UpcomingCard.tsx components/UpcomingInvoicesCard.tsx components/BudgetVsActualCard.tsx "app/(app)/dashboard/page.tsx"
```
Expected: 0 erro nos três; nenhuma linha no grep.

- [ ] **Step 8: Commit**

```bash
git add components/SectionRule.tsx components/BalanceCard.tsx components/CashflowCard.tsx components/UpcomingCard.tsx components/UpcomingInvoicesCard.tsx components/BudgetVsActualCard.tsx "app/(app)/dashboard/page.tsx"
git commit -m "feat(fase7): painel em grade com secoes nomeadas e faixa de indicadores"
```

---

### Task 6: Lançamentos — extrato vira tabela a partir de `md`

O extrato passa a ser uma `<table>` de verdade (Descrição / Categoria / Valor), com a coluna de valores em mono alinhada à direita. Abaixo de `md` o cabeçalho e a coluna de categoria somem e sobram duas colunas — mesma tabela, virada lista. Os filtros viram barra horizontal.

**Files:**
- Modify: `components/TxList.tsx` (reescrito)
- Modify: `components/TxFilters.tsx:55-127`
- Modify: `app/(app)/lancamentos/page.tsx:48-65`
- Test: `test/ui/txList.test.tsx` (novo)

**Interfaces:**
- Consumes: `Valor` (Task 1), `valorText` (Task 1), `groupByDay` de `@/lib/domain/groupByDay` (não muda), `.chip`/`.mlabel`/`.field`/`.btn` (Task 1).
- Produces: `TxList` mantém a prop `groups: Array<{ day: string; items: TxRow[] }>`. Estrutura nova: um `<table>`, um `<tbody>` por dia, cabeçalho de dia como `<tr><th scope="colgroup" colSpan={3}>`.

**Auditoria do âmbar (1 desta task):** `TxList.tsx:72` — badge "Pendente" em `bg-amber-100/text-amber-700`. Classificação: **neutro** ("a confirmar" é tarefa, não erro) → `.chip`.

- [ ] **Step 1: Escrever o teste do `TxList` (vermelho)**

Criar `test/ui/txList.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { TxList } from "@/components/TxList";
import { valorText } from "../helpers/valorText";

afterEach(() => cleanup());

type Grupos = React.ComponentProps<typeof TxList>["groups"];

function linha(over: Record<string, unknown>) {
  return {
    id: "tx_1",
    date: new Date("2026-08-05T15:00:00Z"),
    description: "Mercado",
    amountCents: 18290,
    type: "EXPENSE",
    status: "CLEARED",
    transferDirection: null,
    account: { name: "Conta Teste" },
    category: { name: "Alimentação", icon: null, color: "#123456" },
    createdBy: { name: "Jean", email: null },
    ...over,
  };
}

const GRUPOS = [
  { day: "2026-08-05", items: [linha({}), linha({ id: "tx_2", description: "Salário", type: "INCOME", amountCents: 540000, category: null })] },
] as unknown as Grupos;

describe("TxList", () => {
  it("renderiza uma tabela com as três colunas do sistema", () => {
    render(<TxList groups={GRUPOS} />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Descrição" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Categoria" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Valor" })).toBeInTheDocument();
  });

  it("saída é negativa e entrada é positiva, com sinal explícito", () => {
    render(<TxList groups={GRUPOS} />);
    expect(screen.getByText(valorText("−R$ 182,90"))).toBeInTheDocument();
    expect(screen.getByText(valorText("+R$ 5.400,00"))).toBeInTheDocument();
  });

  it("colapso tabela↔lista: cabeçalho e coluna de categoria só existem a partir de md", () => {
    // jsdom não aplica CSS; o contrato do colapso é a classe que o codifica.
    const { container } = render(<TxList groups={GRUPOS} />);
    expect(container.querySelector("thead")).toHaveClass("max-md:hidden");
    expect(container.querySelector("td[data-col='categoria']")).toHaveClass("hidden", "md:table-cell");
  });

  it("o dia é um cabeçalho de grupo dentro da tabela", () => {
    render(<TxList groups={GRUPOS} />);
    // consulta por texto, não por papel: aria-query mapeia th[scope=rowgroup] de
    // forma inconsistente entre versões, e o que importa aqui é ser <th> do grupo.
    const dia = screen.getByText(/ago/);
    expect(dia.tagName).toBe("TH");
    expect(dia).toHaveAttribute("colspan", "3");
  });

  it("sem lançamentos, mostra o vazio e nenhuma tabela", () => {
    render(<TxList groups={[]} />);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Nenhum lançamento encontrado.")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run test/ui/txList.test.tsx`
Expected: FAIL — `Unable to find role="table"` (hoje o extrato é uma pilha de `<div>`).

- [ ] **Step 3: Reescrever o `TxList`**

Substituir `components/TxList.tsx` inteiro por:

```tsx
import type { TransferDirection, TxType } from "@prisma/client";
import type { listTransactions } from "@/lib/data/transactions";
import { Valor } from "@/components/Valor";

type TxRow = Awaited<ReturnType<typeof listTransactions>>[number];

interface TxListProps {
  groups: Array<{ day: string; items: TxRow[] }>;
}

const DAY_FMT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "short",
  weekday: "short",
});

function formatDay(day: string): string {
  const d = new Date(day + "T12:00:00-03:00");
  return DAY_FMT.format(d);
}

function amountSign(type: TxType, transferDirection: TransferDirection | null): 1 | -1 {
  if (type === "INCOME") return 1;
  if (type === "EXPENSE") return -1;
  // TRANSFER
  if (transferDirection === "IN") return 1;
  return -1; // OUT or null
}

function Linha({ tx }: { tx: TxRow }) {
  const label = tx.description ?? tx.category?.name ?? "Sem descrição";
  const whoCreated = tx.createdBy ? (tx.createdBy.name ?? tx.createdBy.email ?? "—") : "—";
  const cents = amountSign(tx.type, tx.transferDirection) * tx.amountCents;

  return (
    <tr className="border-b border-border last:border-0">
      <td className="py-[var(--row-y)] pr-3 align-baseline">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-foreground">{label}</span>
          {tx.status === "PENDING" && <span className="chip shrink-0">Pendente</span>}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{tx.account.name}</span>
          <span className="shrink-0">·</span>
          <span className="truncate">{whoCreated}</span>
        </div>
      </td>

      <td data-col="categoria" className="hidden w-36 py-[var(--row-y)] pr-3 align-baseline md:table-cell">
        {tx.category ? (
          <span className="chip inline-flex items-center gap-1.5">
            {tx.category.icon ? (
              <span aria-hidden="true">{tx.category.icon}</span>
            ) : (
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: tx.category.color ?? "var(--border-strong)" }}
              />
            )}
            {tx.category.name}
          </span>
        ) : null}
      </td>

      <td className="w-32 py-[var(--row-y)] text-right align-baseline">
        <Valor cents={cents} variante="tab" sinal="sempre" tom="auto" />
      </td>
    </tr>
  );
}

export function TxList({ groups }: TxListProps) {
  if (groups.length === 0) {
    return (
      <div className="rounded-md border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
        Nenhum lançamento encontrado.
      </div>
    );
  }

  return (
    <table className="w-full border-collapse">
      {/* abaixo de md a tabela perde o cabeçalho e a coluna de categoria:
          mesma tabela, virada lista. */}
      <thead className="max-md:hidden">
        <tr className="border-b border-border">
          <th scope="col" className="mlabel pb-1.5 text-left">Descrição</th>
          <th scope="col" className="mlabel pb-1.5 text-left">Categoria</th>
          <th scope="col" className="mlabel pb-1.5 text-right">Valor</th>
        </tr>
      </thead>

      {groups.map(({ day, items }) => (
        <tbody key={day}>
          <tr>
            <th scope="rowgroup" colSpan={3} className="mlabel border-b border-border pb-1 pt-4 text-left">
              {formatDay(day)}
            </th>
          </tr>
          {items.map((tx) => <Linha key={tx.id} tx={tx} />)}
        </tbody>
      ))}
    </table>
  );
}
```

> O `colSpan={3}` no cabeçalho de dia é de propósito maior que as 2 colunas visíveis no celular: o navegador trunca sozinho, e assim a mesma marcação serve os dois tamanhos.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run test/ui/txList.test.tsx`
Expected: PASS (5 testes).

- [ ] **Step 5: `TxFilters` vira barra**

Em `components/TxFilters.tsx`, trocar o container (linha 56) e as classes dos 5 controles + o botão:

```tsx
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2.5">
```

Cada `<select>`/`<input>` (linhas 59, 71, 85, 100, 110) passa a ter `className="field w-auto min-w-[8.5rem] flex-1 md:flex-none"`, e o botão Limpar (linha 122) vira `className="btn btn-ghost shrink-0"`.

> `md:flex-none` é o que faz a barra virar horizontal no desktop em vez de esticar cada campo.

- [ ] **Step 6: Página de lançamentos**

Substituir `app/(app)/lancamentos/page.tsx` linhas 48–65 por:

```tsx
  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Lançamentos</h1>

      <ConfirmBanner items={pending} />

      <Suspense fallback={null}>
        <TxFilters
          accounts={accounts}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          current={{ accountId, categoryId, from, to, status: statusParam }}
        />
      </Suspense>

      <TxList groups={groups} />
    </div>
  );
```

- [ ] **Step 7: Gate completo**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Expected: 240 + novos passando; 0 erro.

- [ ] **Step 8: Commit**

```bash
git add components/TxList.tsx components/TxFilters.tsx "app/(app)/lancamentos/page.tsx" test/ui/txList.test.tsx
git commit -m "feat(fase7): extrato vira tabela a partir de md e filtros viram barra"
```

---

### Task 7: Contas e detalhe do cartão

Ativos e Cartões em duas colunas a partir de `md`. O detalhe do cartão ganha faixa de indicadores e as faturas viram tabela com a régua dupla antes do total — convenção contábil, não enfeite.

**Files:**
- Modify: `components/AccountCard.tsx:27-84`
- Modify: `app/(app)/contas/page.tsx:24-72`
- Modify: `app/(app)/contas/[id]/page.tsx:34-62`
- Test: nenhum novo (restyle; `AccountCard` e as duas páginas não têm teste hoje e continuam sem — a cobertura nova exigida pela spec §7 é a das Tasks 1, 2 e 6).

**Interfaces:**
- Consumes: `Valor`, `SectionRule`, `.bloco`/`.chip`/`.btn`/`.mlabel`, `AccountWithBalance` de `@/lib/data/accounts` (não muda), `getCardInvoices` (não muda).
- Produces: nada de API nova. `AccountCard` mantém a prop `{ account: AccountWithBalance }`.

- [ ] **Step 1: `AccountCard` no sistema**

Substituir `components/AccountCard.tsx` linhas 27–84 (o `<div>` do card, até antes do `<AccountFormSheet`) por:

```tsx
      <div className="bloco">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-foreground">{account.name}</span>
              {account.archived && <span className="chip shrink-0">Arquivada</span>}
            </div>
            <span className="text-xs text-muted-foreground">{TYPE_LABELS[account.type]}</span>
          </div>

          {isCard ? (
            <div className="shrink-0 text-right">
              <span className="mlabel mb-0.5 block">Fatura atual</span>
              <Valor cents={-(account.currentInvoiceCents ?? 0)} variante="kpi" tom="auto" />
            </div>
          ) : (
            <span className="shrink-0">
              <Valor cents={account.balanceCents} variante="kpi" tom={account.balanceCents < 0 ? "auto" : "neutro"} />
            </span>
          )}
        </div>

        {isCard && (
          <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            {account.creditLimitCents != null && (
              <div className="flex items-center justify-between">
                <span>Limite usado</span>
                <span className="valor font-mono">
                  {formatCents(account.creditUsedCents ?? 0)} / {formatCents(account.creditLimitCents)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span>
                {account.daysToClosing != null ? `Fecha em ${account.daysToClosing}d` : "—"}
                {" · "}
                {account.daysToDue != null ? `Vence em ${account.daysToDue}d` : "—"}
              </span>
              <Link href={`/contas/${account.id}`} className="text-primary underline">
                Faturas →
              </Link>
            </div>
          </div>
        )}

        {!account.archived && (
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <button type="button" onClick={() => setEditOpen(true)} className="btn btn-ghost">
              Editar
            </button>
            <ArchiveButton id={account.id} onRefresh={() => router.refresh()} />
          </div>
        )}
      </div>
```

E adicionar `import { Valor } from "@/components/Valor";` no topo.

> `ArchiveButton` vive em `AccountFormSheet.tsx` e o gatilho dele já é um link discreto (`text-muted-foreground underline`) — não mexer. O tratamento destrutivo de arquivar está no **botão de confirmar do `ConfirmDialog`**, resolvido na Task 3 via `destrutivo`. Aqui basta conferir que o dialog de "Arquivar conta" abre com o botão em `btn-danger`.

- [ ] **Step 2: Duas colunas na lista de contas**

Substituir `app/(app)/contas/page.tsx` linhas 24–72 por:

```tsx
  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Contas</h1>
        <NovaContaButton />
      </div>

      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma conta ainda. Crie a primeira!</p>
      ) : (
        <div className="grid gap-[var(--stack)] md:grid-cols-2">
          {assets.length > 0 && (
            <section>
              <SectionRule>Ativos</SectionRule>
              <ul className="flex flex-col gap-3">
                {assets.map((account) => (
                  <li key={account.id}><AccountCard account={account} /></li>
                ))}
              </ul>
            </section>
          )}
          {cards.length > 0 && (
            <section>
              <SectionRule>Cartões</SectionRule>
              <ul className="flex flex-col gap-3">
                {cards.map((account) => (
                  <li key={account.id}><AccountCard account={account} /></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {archived.length > 0 && (
        <details>
          <summary className="cursor-pointer select-none text-sm font-medium text-muted-foreground hover:text-foreground">
            Arquivadas ({archived.length})
          </summary>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {archived.map((account) => (
              <li key={account.id}><AccountCard account={account} /></li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
```

E adicionar `import { SectionRule } from "@/components/SectionRule";` no topo.

- [ ] **Step 3: Detalhe do cartão — indicadores + tabela de faturas com régua dupla**

Substituir `app/(app)/contas/[id]/page.tsx` linhas 34–62 por:

```tsx
  const emAberto = invoices
    .filter((inv) => inv.status !== "PAID")
    .reduce((soma, inv) => soma + inv.totalCents, 0);

  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">{account.name}</h1>

      <div className="grid gap-4 sm:grid-cols-3 sm:gap-0">
        <div>
          <span className="mlabel mb-1.5 block">Fatura atual</span>
          <Valor cents={-(account.currentInvoiceCents ?? 0)} variante="hero" tom="auto" />
        </div>
        <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
          <span className="mlabel mb-1.5 block">Fecha em</span>
          <span className="text-lg font-semibold">{account.daysToClosing != null ? `${account.daysToClosing}d` : "—"}</span>
        </div>
        <div className="sm:border-l sm:border-border sm:pl-[1.15rem]">
          <span className="mlabel mb-1.5 block">Vence em</span>
          <span className="text-lg font-semibold">{account.daysToDue != null ? `${account.daysToDue}d` : "—"}</span>
        </div>
      </div>

      {invoices.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma fatura ainda. Lance uma compra no cartão.</p>
      ) : (
        <section>
          <SectionRule>Faturas</SectionRule>
          <table className="w-full border-collapse">
            <thead className="max-md:hidden">
              <tr className="border-b border-border">
                <th scope="col" className="mlabel pb-1.5 text-left">Mês</th>
                <th scope="col" className="mlabel pb-1.5 text-left">Fecha · vence · status</th>
                <th scope="col" className="mlabel pb-1.5 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id} className="border-b border-border align-baseline">
                  <td className="py-[var(--row-y)] pr-3 text-sm font-medium text-foreground">{inv.month}</td>
                  <td className="py-[var(--row-y)] pr-3 text-xs text-muted-foreground">
                    <div>
                      Fecha {FMT.format(inv.closingDate)} · Vence {FMT.format(inv.dueDate)}
                      <span className="chip ml-1.5">{STATUS_LABEL[inv.status]}</span>
                    </div>
                    {inv.status !== "PAID" && inv.totalCents > 0 && (
                      <InvoicePayButton invoiceId={inv.id} totalCents={inv.totalCents} assetAccounts={assetAccounts} />
                    )}
                  </td>
                  <td className="py-[var(--row-y)] text-right">
                    <Valor cents={-inv.totalCents} variante="tab" sinal="sempre" tom="auto" />
                  </td>
                </tr>
              ))}
              {/* régua dupla: o que vem abaixo é de outra ordem */}
              <tr className="border-t-2 border-border-strong">
                <td colSpan={2} className="pt-2.5 text-sm font-semibold text-foreground">Total em aberto</td>
                <td className="pt-2.5 text-right">
                  <Valor cents={-emAberto} variante="tab" sinal="sempre" tom="auto" className="font-semibold" />
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
```

E ajustar os imports: remover `formatCents` (não é mais usado), adicionar `import { Valor } from "@/components/Valor";` e `import { SectionRule } from "@/components/SectionRule";`.

- [ ] **Step 4: Gate completo + varredura**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Depois:
```bash
grep -rEn '(text|bg|border)-(red|amber|emerald|green|blue)-[0-9]{2,3}' components/AccountCard.tsx "app/(app)/contas/page.tsx" "app/(app)/contas/[id]/page.tsx"
```
Expected: 0 erro; nenhuma linha.

- [ ] **Step 5: Commit**

```bash
git add components/AccountCard.tsx "app/(app)/contas/page.tsx" "app/(app)/contas/[id]/page.tsx"
git commit -m "feat(fase7): contas em duas colunas e faturas em tabela com regua dupla"
```

---

### Task 8: Planejamento — orçamento, caixinhas e recorrências

Três rotas com o mesmo problema: lista mobile-only e medidor em três cores. Aqui também mora a **única atualização de teste desta fase**: `test/ui/sinkingFundManager.test.tsx` afirma o texto do dinheiro num só elemento, e o `<Valor>` quebra o valor em `<span>`s.

> **Correção à spec §3:** a spec diz "zero asserções de `R$` no DOM em todo `test/`". Não é bem zero — `test/ui/sinkingFundManager.test.tsx:74-75` usa `getByText(nbsp("+" + formatCents(10000)))`. É **uma** exceção, e ela é atualizada aqui, no mesmo commit que muda o markup, como manda a regra da spec §7.

**Files:**
- Modify: `components/BudgetManager.tsx:35-85`
- Modify: `components/SinkingFundManager.tsx:94-226`
- Modify: `components/RecurringManager.tsx:97-177`
- Modify: `app/(app)/mais/orcamento/page.tsx:11-16`
- Modify: `app/(app)/mais/caixinhas/page.tsx:13-18`
- Modify: `app/(app)/mais/recorrencias/page.tsx:28-41`
- Test: `test/ui/sinkingFundManager.test.tsx:73-75` (atualizar); `test/ui/budgetManager.test.tsx` continua verde sem edição.

**Interfaces:**
- Consumes: `Valor`, `valorText`, `SectionRule`, `.bloco`/`.meter`/`.chip`/`.chip-pos`/`.chip-neg`/`.field`/`.btn`, `summarizeBudgetRow`, `summarizeSinkingFund` (nenhum dos dois muda).
- Produces: nada de API nova. Todos os `aria-label` de controle ficam **idênticos** (`Orçamento de ${name}`, `Extrato de ${name}`, `Valor do aporte`, `Valor do resgate`, `Excluir ${name}`, `Dia do mês`, `Início`) — é o que mantém 240 testes verdes.

**Auditoria do âmbar (5 desta task):**

| Arquivo:linha | Uso hoje | Classificação | Troca |
|---|---|---|---|
| `BudgetManager.tsx:54` | `bg-amber-500` em `warn` | **neutro** | medidor `--primary`; só `over` fica `--negative` |
| `SinkingFundManager.tsx:113` | `bg-amber-100/text-amber-700` em "pausada" | **neutro** | `.chip` |
| `SinkingFundManager.tsx:113` | `bg-emerald-100/text-emerald-700` em "completa" | **positivo** | `.chip chip-pos` |
| `RecurringManager.tsx:113` | `bg-red-500`/`bg-emerald-500` no par Despesa/Receita | **dinheiro** | `bg-negative`/`bg-positive` com `text-background` |
| `QuickAddSheet.tsx:312` | já tratado na Task 3 | — | — |

- [ ] **Step 1: `BudgetManager` — medidor no sistema**

Substituir `components/BudgetManager.tsx` linhas 35–85 por:

```tsx
  return (
    <div className="flex flex-col gap-3">
      {error && <p role="alert" aria-live="assertive" className="text-xs text-negative">{error}</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const s = summarizeBudgetRow(r);
          return (
            <li key={r.categoryId} className="bloco">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  {r.icon ? `${r.icon} ` : ""}{r.name}
                  {s.status === "over" && r.orcadoCents > 0 && <span className="chip chip-neg ml-1.5">Estourado</span>}
                  {s.status === "warn" && <span className="chip ml-1.5">Projeção acima</span>}
                </span>
                <span className={`valor font-mono text-xs ${s.status === "over" ? "text-negative" : "text-muted-foreground"}`}>
                  {formatCents(r.realizadoCents)}{r.orcadoCents > 0 ? ` / ${formatCents(r.orcadoCents)}` : ""}
                </span>
              </div>
              {r.orcadoCents > 0 && (
                <div className={`meter mt-2 ${s.status === "over" ? "over" : ""}`}>
                  <span style={{ width: `${s.pct}%` }} />
                </div>
              )}
              <div className="mt-3 flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                  <input
                    inputMode="decimal"
                    aria-label={`Orçamento de ${r.name}`}
                    defaultValue={r.orcadoCents > 0 ? centsToReais(r.orcadoCents) : ""}
                    onChange={(e) => setDrafts((d) => ({ ...d, [r.categoryId]: e.target.value }))}
                    placeholder="0,00"
                    className="field pl-8 font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => save(r.categoryId, r.orcadoCents)}
                  disabled={busyId === r.categoryId}
                  className="btn btn-primary shrink-0"
                >
                  {busyId === r.categoryId ? "Salvando…" : "Salvar"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
```

> O `role="alert"` continua fora do `<ul>` e com `aria-live="assertive"` — `test/ui/budgetManager.test.tsx` checa exatamente isso.

- [ ] **Step 2: `SinkingFundManager` — chips, medidor e `<Valor>` no extrato**

Em `components/SinkingFundManager.tsx`:

Linha 89–92 (botão "+ Nova caixinha") → `className="btn btn-primary"` (manter o texto exato: o teste consulta `{ name: "+ Nova caixinha" }`).

Linha 108 → `<li key={f.id} className="bloco">`.

Linhas 112–120 (badge + barra):

```tsx
                    {s.status !== "em-andamento" && (
                      <span className={`chip ${s.status === "completa" ? "chip-pos" : ""}`}>{s.status}</span>
                    )}
                  </div>
                  <div className="meter mt-2">
                    <span style={{ width: `${s.pct}%` }} />
                  </div>
```

Linhas 121–126 (o par de rodapé) → trocar as duas `<span className="tabular-nums">` por `<span className="valor font-mono">`.

Linha 132 → `className="rounded-sm border border-negative px-3 py-2 text-xs text-negative"`.
Linha 143 (input) → `className="field pl-8 font-mono"`.
Linha 150 → `className="btn btn-primary"`.
Linha 157 → `className="btn btn-ghost text-xs"`.
Linhas 165 e 169 (Contribuir / Resgatar) → `className="btn btn-ghost"`.
Linha 174 (editar) → `className="btn btn-ghost"`.
Linha 177 (excluir) → `className="btn btn-danger"` (mantendo `aria-label={`Excluir ${f.name}`}`).
Linha 194 → `className="fixed inset-0 z-40 bg-[var(--scrim)]"`.
Linha 199 → `className="fixed bottom-0 left-0 right-0 z-50 max-h-[70vh] overflow-y-auto rounded-t-lg border-t border-border bg-card p-6 shadow-overlay"`.
Linha 288 → `className="mb-3 rounded-sm border border-negative px-3 py-2 text-sm text-negative"`.
Linha 322 → `className="btn btn-primary mt-1 w-full py-3"`.

E o valor de cada linha do extrato (linhas 217–219):

```tsx
                    <Valor
                      cents={e.kind === "WITHDRAWAL" ? -e.amountCents : e.amountCents}
                      variante="tab"
                      sinal="sempre"
                      tom="auto"
                    />
```

Adicionar `import { Valor } from "@/components/Valor";` no topo.

- [ ] **Step 3: Atualizar o teste da caixinha (mesmo commit)**

Em `test/ui/sinkingFundManager.test.tsx`, substituir as linhas 73–75 por:

```tsx
    // O <Valor> quebra o dinheiro em spans (símbolo e centavos rebaixados), então
    // getByText de texto corrido não acha mais — o matcher compara o nó .valor inteiro.
    expect(screen.getByText(valorText(`+${formatCents(10000)}`))).toBeInTheDocument();
    expect(screen.getByText(valorText(`−${formatCents(3000)}`))).toBeInTheDocument();
```

E adicionar o import no topo do arquivo, junto dos outros:

```tsx
import { valorText } from "../helpers/valorText";
```

Run: `npx vitest run test/ui/sinkingFundManager.test.tsx`
Expected: PASS (3 testes).

- [ ] **Step 4: `RecurringManager` — lista vira tabela a partir de `md`**

Em `components/RecurringManager.tsx`:

Linha 97 → `className="btn btn-primary"`.
Linha 103 → `className="bloco space-y-3"`.
Linha 105 → `className="rounded-sm border border-negative px-3 py-2 text-sm text-negative"`.
Linha 113 →
```tsx
                className={`flex-1 rounded-md py-2 text-sm font-semibold ${type === t ? (t === "EXPENSE" ? "bg-negative text-background" : "bg-positive text-background") : "bg-muted text-muted-foreground"}`}>
```
Linhas 129, 130, 132, 136, 142, 148, 152 (todos os campos) → `className="field"` (o de linha 142 fica `field flex-1`, o de 148 fica `field w-24`).
Linha 154 → `className="btn btn-primary w-full py-2.5"`.
Linha 161 → `className="rounded-md border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground"`.

E substituir a lista (linhas 163–177) pela tabela:

```tsx
        <table className="w-full border-collapse">
          <thead className="max-md:hidden">
            <tr className="border-b border-border">
              <th scope="col" className="mlabel pb-1.5 text-left">Nome</th>
              <th scope="col" className="mlabel pb-1.5 text-left">Regra</th>
              <th scope="col" className="mlabel pb-1.5 text-right">Valor</th>
              <th scope="col" className="mlabel pb-1.5 text-right">Ação</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className="border-b border-border align-baseline last:border-0">
                <td className="py-[var(--row-y)] pr-3 text-sm font-medium text-foreground">{r.name}</td>
                <td className="hidden py-[var(--row-y)] pr-3 text-xs text-muted-foreground md:table-cell">
                  {KIND_LABEL[kindOf(r)]} · {r.frequency === "WEEKLY" ? "Semanal" : r.frequency === "MONTHLY" ? `Mensal (dia ${r.dayOfMonth})` : `Anual (dia ${r.dayOfMonth})`} · {r.account.name}
                </td>
                <td className="py-[var(--row-y)] pr-3 text-right">
                  <Valor cents={r.type === "INCOME" ? r.amountCents : -r.amountCents} variante="tab" sinal="sempre" tom="auto" />
                </td>
                <td className="py-[var(--row-y)] text-right">
                  <button type="button" onClick={() => remove(r.id)} aria-label={`Excluir ${r.name}`} className="btn btn-danger">
                    excluir
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
```

Adicionar `import { Valor } from "@/components/Valor";` e remover o import de `formatCents` se ele deixar de ser usado no arquivo.

- [ ] **Step 5: Padding e título das três rotas**

Em `app/(app)/mais/orcamento/page.tsx`, `app/(app)/mais/caixinhas/page.tsx` e `app/(app)/mais/recorrencias/page.tsx`, trocar o wrapper e o `<h1>` (mesmo padrão nas três — só muda o texto):

```tsx
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Orçamento</h1>
```
(`Caixinhas` e `Recorrências` nas outras duas; a de recorrências perde o `px-4 py-4` duplicado e o `space-y-4` vira o `flex flex-col gap-4` acima.)

- [ ] **Step 6: Gate completo + varredura**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Depois:
```bash
grep -rEn '(text|bg|border)-(red|amber|emerald|green|blue)-[0-9]{2,3}' components/BudgetManager.tsx components/SinkingFundManager.tsx components/RecurringManager.tsx "app/(app)/mais/orcamento/page.tsx" "app/(app)/mais/caixinhas/page.tsx" "app/(app)/mais/recorrencias/page.tsx"
```
Expected: 0 erro; nenhuma linha.

- [ ] **Step 7: Commit**

```bash
git add components/BudgetManager.tsx components/SinkingFundManager.tsx components/RecurringManager.tsx "app/(app)/mais/orcamento/page.tsx" "app/(app)/mais/caixinhas/page.tsx" "app/(app)/mais/recorrencias/page.tsx" test/ui/sinkingFundManager.test.tsx
git commit -m "feat(fase7): orcamento, caixinhas e recorrencias no sistema visual novo"
```

---

### Task 9: Configuração — categorias, espaços e perfil

A árvore de categorias passa a marcar profundidade com fio, não com caixa. A tela Espaços — a mais crua do app — entra no sistema. O Perfil vira bloco único, com "Sair" em tratamento destrutivo (hoje é vermelho solto num card).

**Files:**
- Modify: `components/CategoryManager.tsx` (linhas 68–113 e as 15 ocorrências de cor cravada)
- Modify: `components/ThemeToggle.tsx:46-62`
- Modify: `components/LogoutButton.tsx:25-34`
- Modify: `components/WorkspaceSwitcher.tsx` (exportar `KIND_COR`)
- Modify: `app/(app)/mais/categorias/page.tsx:12-18`
- Modify: `app/(app)/mais/espacos/page.tsx` (reescrito)
- Modify: `app/(app)/mais/perfil/page.tsx:10-39`
- Test: `test/ui/logoutButton.test.tsx` e `test/ui/themeToggle.test.tsx` continuam verdes sem edição (papéis e rótulos idênticos).

**Interfaces:**
- Consumes: `.bloco`/`.field`/`.btn`/`.chip`/`.mlabel`, `SectionRule`, `listWorkspaces`/`listMembers`/`listInvites` (não mudam).
- Produces: `components/WorkspaceSwitcher.tsx` passa a exportar
  ```ts
  export const KIND_COR: Record<WorkspaceKind, string>; // valores "var(--chart-N)"
  ```
  para a tela Espaços usar a **mesma** cor por `kind` do seletor. Dois lugares pintando `kind` com paletas diferentes era parte do problema.

- [ ] **Step 1: Árvore de categorias com fio de profundidade**

Em `components/CategoryManager.tsx`, substituir o `<li>` do `CategoryRow` (linhas 68–71) por:

```tsx
      <li className="flex items-center gap-2 border-b border-border py-[var(--row-y)] pl-2 last:border-0">
        {/* profundidade marcada por fio, não por caixa aninhada */}
        {Array.from({ length: depth }).map((_, i) => (
          <span key={i} aria-hidden="true" className="ml-2 h-5 w-px shrink-0 bg-border" />
        ))}
```

E remover o `style={{ paddingLeft: … }}` que ficava nessa mesma tag.

Depois, aplicar a tabela da Task 3 às 15 ocorrências restantes do arquivo:
- linha 94 → `className="btn btn-ghost text-xs"`
- linha 101 (arquivar, já neutro) → `className="btn btn-ghost text-xs"`
- linha 108 → `className="btn btn-danger text-xs"`
- linhas 192, 376, 470 (blocos de erro) → `className="rounded-sm border border-negative px-3 py-2 text-sm text-negative"` (mantendo `role="alert"` e `aria-live="assertive"`)
- linhas 204, 220, 235, 259, 389, 400 (campos) → `className="field"`
- linhas 223 (erro de campo) → `className="mt-1 text-xs text-negative"`
- linhas 277, 415 (salvar) → `className="btn btn-primary flex-1 py-2"` / `className="btn btn-primary w-full py-3"`
- linha 478 (nova categoria) → `className="w-full rounded-md border-2 border-dashed border-border py-3 text-sm font-medium text-muted-foreground hover:border-primary hover:text-primary"`
- linha 187 (form de criação) → `className="bloco space-y-3"`

- [ ] **Step 2: Página de categorias**

Substituir `app/(app)/mais/categorias/page.tsx` linhas 12–18 por:

```tsx
  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Categorias</h1>
      <CategoryManager expenseTree={expenseTree} incomeTree={incomeTree} />
    </div>
  );
```

- [ ] **Step 3: Exportar a cor por `kind`**

Em `components/WorkspaceSwitcher.tsx`, tornar o mapa criado na Task 3 exportado:

```tsx
// cor por kind, decorativa (aria-hidden) — o nome ao lado é quem carrega a informação
export const KIND_COR: Record<WorkspaceKind, string> = {
  PERSONAL: "var(--chart-2)",
  BUSINESS: "var(--chart-1)",
  OTHER: "var(--chart-6)",
};
```

- [ ] **Step 4: Tela Espaços no sistema**

Substituir `app/(app)/mais/espacos/page.tsx` inteiro por:

```tsx
import { listWorkspaces, createWorkspace } from "@/lib/actions/workspaces";
import { listMembers, inviteToWorkspace, listInvites } from "@/lib/actions/members";
import { SectionRule } from "@/components/SectionRule";
import { KIND_COR } from "@/components/WorkspaceSwitcher";

export default async function Espacos() {
  const spaces = await listWorkspaces();
  const members = await listMembers();
  const invites = await listInvites();

  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Espaços</h1>

      <section>
        <SectionRule>Seus espaços</SectionRule>
        <ul className="grid gap-3 md:grid-cols-2">
          {spaces.map((s) => (
            <li key={s.id} className="bloco flex items-center gap-2.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: KIND_COR[s.kind] }} />
              <span className="flex-1 truncate text-sm font-medium text-foreground">{s.name}</span>
              <span className="chip">{s.role}</span>
            </li>
          ))}
        </ul>
        <form
          action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "OTHER"); }}
          className="mt-3 flex gap-2"
        >
          <input name="name" placeholder="Novo espaço" aria-label="Nome do novo espaço" className="field flex-1" required />
          <button className="btn btn-primary shrink-0">Criar</button>
        </form>
      </section>

      <section>
        <SectionRule>Membros</SectionRule>
        <ul className="divide-y divide-border">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center justify-between gap-2 py-[var(--row-y)] text-sm">
              <span className="truncate text-foreground">{m.email}</span>
              <span className="chip">{m.role}</span>
            </li>
          ))}
        </ul>
        <form
          action={async (fd: FormData) => { "use server"; await inviteToWorkspace(String(fd.get("email"))); }}
          className="mt-3 flex gap-2"
        >
          <input name="email" type="email" placeholder="email@convidado" aria-label="E-mail do convidado" className="field flex-1" required />
          <button className="btn btn-primary shrink-0">Convidar</button>
        </form>
      </section>

      <section>
        <SectionRule>Convites pendentes</SectionRule>
        {invites.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum convite pendente.</p>
        ) : (
          <ul className="divide-y divide-border">
            {invites.map((i) => (
              <li key={i.id} className="break-all py-[var(--row-y)] text-sm text-muted-foreground">
                {i.email} → <code className="font-mono text-xs">/invite/{i.token}</code>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
```

> A seção "Configurações" com os 4 links azuis some: ela duplicava a sidebar e o hub `/mais`, que agora saem da mesma fonte (`lib/nav.ts`). Nenhum teste referencia esses links.

- [ ] **Step 5: `ThemeToggle` e `LogoutButton` restilizados**

Em `components/ThemeToggle.tsx`, substituir as linhas 46–62 por:

```tsx
  return (
    <div role="radiogroup" aria-label="Tema" className="flex gap-1 rounded-md border border-border p-1">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          onClick={() => select(o.value)}
          className={`flex-1 rounded-sm py-2 text-sm font-medium ${
            theme === o.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
```

Em `components/LogoutButton.tsx`, substituir as linhas 25–34 por:

```tsx
  return (
    <button type="button" onClick={handleLogout} disabled={busy} className="btn btn-danger w-full py-3">
      {busy ? "Saindo…" : "Sair"}
    </button>
  );
```

> Papel e nome acessível idênticos — `test/ui/logoutButton.test.tsx` e `test/ui/themeToggle.test.tsx` seguem verdes.

- [ ] **Step 6: Perfil em bloco único**

Substituir `app/(app)/mais/perfil/page.tsx` linhas 10–39 por:

```tsx
  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Perfil</h1>

      <div className="flex items-center gap-3">
        {user?.image ? (
          // avatar do Google (domínio externo, 56px) — next/image não paga o custo aqui
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full" />
        ) : (
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-lg font-bold text-muted-foreground">
            {(user?.name ?? user?.email ?? "?").charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{user?.name ?? "—"}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email ?? ""}</p>
        </div>
      </div>

      <section>
        <SectionRule>Tema</SectionRule>
        <ThemeToggle />
      </section>

      <section>
        <SectionRule>Sessão</SectionRule>
        <LogoutButton />
      </section>

      <p className="text-center text-xs text-muted-foreground">App Finanças v{pkg.version}</p>
    </div>
  );
```

E adicionar `import { SectionRule } from "@/components/SectionRule";` aos imports.

- [ ] **Step 7: Gate completo + varredura**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Depois:
```bash
grep -rEn '(text|bg|border)-(red|amber|emerald|green|blue|zinc)-[0-9]{2,3}' components/CategoryManager.tsx components/ThemeToggle.tsx components/LogoutButton.tsx "app/(app)/mais/categorias/page.tsx" "app/(app)/mais/espacos/page.tsx" "app/(app)/mais/perfil/page.tsx"
```
Expected: 0 erro; nenhuma linha.

- [ ] **Step 8: Commit**

```bash
git add components/CategoryManager.tsx components/ThemeToggle.tsx components/LogoutButton.tsx components/WorkspaceSwitcher.tsx "app/(app)/mais/categorias/page.tsx" "app/(app)/mais/espacos/page.tsx" "app/(app)/mais/perfil/page.tsx"
git commit -m "feat(fase7): categorias por fio, tela Espacos no sistema e perfil em bloco unico"
```

---

### Task 10: As 4 rotas fora do shell — login, onboarding, convite e offline

São de 12 a 23 linhas cada e hoje não têm tratamento nenhum (um `<button className="rounded border">` solto no meio da tela). Ganham a mesma moldura: composição centrada com `max-w` e a marca em latão.

**Files:**
- Create: `components/AuthShell.tsx`
- Modify: `app/(auth)/login/page.tsx` (reescrito)
- Modify: `app/onboarding/page.tsx` (reescrito)
- Modify: `app/invite/[token]/page.tsx:16-22`
- Modify: `app/~offline/page.tsx:6-15`
- Modify: `app/~offline/retry-button.tsx:5-12`
- Test: nenhum novo.

**Interfaces:**
- Consumes: `.btn`/`.field`/`.bloco` (Task 1).
- Produces:
  ```tsx
  // components/AuthShell.tsx
  export function AuthShell(props: {
    titulo: string;
    descricao?: string;
    children: React.ReactNode;
  }): React.ReactElement;
  ```

- [ ] **Step 1: Criar a moldura**

Criar `components/AuthShell.tsx`:

```tsx
import type { ReactNode } from "react";

/**
 * Moldura das rotas fora do shell (app): login, onboarding, convite e offline.
 * A marca aparece em latão — é um dos três lugares onde o acento existe.
 */
export function AuthShell({
  titulo,
  descricao,
  children,
}: {
  titulo: string;
  descricao?: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-primary" />
          <span className="text-sm font-semibold tracking-[-0.015em] text-foreground">Finanças</span>
        </div>

        <h1 className="text-xl font-semibold tracking-[-0.025em] text-foreground">{titulo}</h1>
        {descricao && <p className="mt-1.5 text-sm text-muted-foreground">{descricao}</p>}

        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
```

- [ ] **Step 2: Login**

Substituir `app/(auth)/login/page.tsx` inteiro por:

```tsx
import { signIn } from "@/lib/auth";
import { AuthShell } from "@/components/AuthShell";

export default function Login() {
  return (
    <AuthShell titulo="Entrar" descricao="Suas finanças por espaços isolados.">
      <form action={async () => { "use server"; await signIn("google", { redirectTo: "/api/post-login" }); }}>
        <button className="btn btn-primary w-full py-3">Entrar com Google</button>
      </form>
    </AuthShell>
  );
}
```

- [ ] **Step 3: Onboarding**

Substituir `app/onboarding/page.tsx` inteiro por:

```tsx
import { createWorkspace } from "@/lib/actions/workspaces";
import { AuthShell } from "@/components/AuthShell";

export default function Onboarding() {
  return (
    <AuthShell titulo="Crie seu espaço" descricao="Você ainda não tem um espaço. Um espaço isola contas, lançamentos e orçamento.">
      <form
        action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "PERSONAL"); }}
        className="flex flex-col gap-3"
      >
        <input name="name" defaultValue="Pessoal" aria-label="Nome do espaço" className="field" required />
        <button className="btn btn-primary w-full py-3">Criar espaço</button>
      </form>
    </AuthShell>
  );
}
```

- [ ] **Step 4: Convite**

Substituir `app/invite/[token]/page.tsx` linhas 16–22 por:

```tsx
  return (
    <AuthShell titulo="Convite" descricao="Você foi convidado para um espaço compartilhado.">
      <form action={accept}>
        <button className="btn btn-primary w-full py-3">Aceitar convite</button>
      </form>
    </AuthShell>
  );
```

E adicionar `import { AuthShell } from "@/components/AuthShell";` no topo.

> A spec pede "estados de convite válido/inválido usando neutro e `--negative`". O caminho de inválido hoje não existe nesta página — `acceptInviteCore` lança e o erro sobe. Criar tratamento de erro aqui seria **mudança de comportamento**, que está fora do escopo desta fase (spec §8). Fica registrado como pendência para uma fase futura; o que esta task entrega é a moldura.

- [ ] **Step 5: Offline**

Substituir `app/~offline/page.tsx` linhas 6–15 por:

```tsx
export default function OfflinePage() {
  return (
    <AuthShell titulo="Você está sem conexão" descricao="Esta tela ainda não tem cópia salva neste dispositivo.">
      <RetryButton />
    </AuthShell>
  );
}
```

E ajustar os imports (adicionar `AuthShell`; o `📡` sai — o tom é informativo, não de erro, e a moldura já carrega a marca).

Substituir `app/~offline/retry-button.tsx` linhas 5–12 por:

```tsx
  return (
    <button type="button" onClick={() => window.location.reload()} className="btn btn-primary w-full py-3">
      Tentar de novo
    </button>
  );
```

- [ ] **Step 6: Gate completo**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Expected: 0 erro nos três.

- [ ] **Step 7: Commit**

```bash
git add components/AuthShell.tsx "app/(auth)/login/page.tsx" app/onboarding/page.tsx "app/invite/[token]/page.tsx" "app/~offline/page.tsx" "app/~offline/retry-button.tsx"
git commit -m "feat(fase7): moldura unica para login, onboarding, convite e offline"
```

---

### Task 11: Fechamento — varredura final e smoke test da Fase 7

O gate que prova o objetivo da fase: **nenhuma cor cravada fora do `:root`**. Mais o roteiro de smoke manual, que é o gate final do usuário (subagent valida build/tsc/vitest, não navega no browser).

**Files:**
- Modify: `README.md` (append de uma seção)
- Modify: qualquer arquivo que a varredura acusar (esperado: nenhum)
- Test: nenhum novo.

**Interfaces:** nenhuma.

- [ ] **Step 1: Varredura de cor no app inteiro**

> A primeira versão desta varredura só cobria a paleta **numerada** (`red-600`, `blue-500`…) e por isso deixava
> passar `bg-black/40`, `text-white` e os raios/sombras da escala antiga — foi assim que oito sobras
> sobreviveram até a Task 8. A regex abaixo é a corrigida: cobre `black`/`white` com e sem opacidade, e os
> `rounded-*`/`shadow-*` que o sistema novo aposentou (o sistema só tem `rounded-sm|md|lg` e `shadow-overlay`).

Run:
```bash
grep -rEn '(text|bg|border|ring|from|to|via|divide|fill|stroke|placeholder|accent|decoration|outline)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)([-/][0-9]{1,3})?|rounded-(xl|2xl|3xl|t-xl|t-2xl)|shadow-(sm|md|lg|xl|2xl)' app components
```
Expected: **nenhuma linha**. Se sobrar alguma, corrigir pela tabela da Task 3 antes de seguir.

- [ ] **Step 2: Varredura de hex fora do `globals.css`**

Run:
```bash
grep -rEn '#[0-9a-fA-F]{6}\b' app components --include=*.tsx --include=*.ts
```
Expected: só os quatro pontos de `theme-color`/manifest (`#FBFAF6` e `#0A0E17` em `app/layout.tsx`, `app/manifest.ts`, `components/ThemeToggle.tsx`). Qualquer outro hex é bug — trocar por token.

- [ ] **Step 3: Confirmar que a adaptação para desktop existe**

Run:
```bash
grep -rEno '(sm|md|lg|xl):' app components | wc -l
```
Expected: bem acima de zero (a spec media **0** antes desta fase).

- [ ] **Step 4: Gate completo, uma última vez**

Run, um por vez: `npm test` → `npx tsc --noEmit` → `npm run build`.
Expected: 240 + os novos (`valor`, `appShell`, `bottomNav`, `quickAddButton`, `txList`) passando; 0 erro de tipo; build limpo.

- [ ] **Step 5: Escrever o smoke test da Fase 7 no README**

Append ao fim de `README.md`:

```markdown
## Smoke test (Fase 7 — redesign de layout)

> `npm run build && npm start` (produção). Conferir **nos dois temas** (Perfil → Claro/Escuro) e **nos dois tamanhos** (janela larga ≥1280px e janela estreita <1024px, ou celular de verdade).

### Sistema visual
- [ ] O app não está mais em Arial: o texto é Geist (compare com `docs/design/referencia-visual.html` lado a lado).
- [ ] Nenhum azul/verde/vermelho da paleta antiga sobrou: ação é latão, entrada é fria, saída é quente.
- [ ] Todo valor negativo aparece com o sinal `−` explícito, e continua legível em preto e branco (screenshot em escala de cinza).
- [ ] No escuro, valores negativos são legíveis (o `text-red-600` sobre fundo escuro estava em ~4,1:1 e falhava).

### Desktop (≥1024px)
- [ ] A sidebar aparece com os 9 destinos em duas seções nomeadas + rodapé (Espaços, Perfil); "Mais" **não** tem link.
- [ ] O item da rota atual está em latão; navegar entre rotas move a marcação.
- [ ] O seletor de espaço está no topo da sidebar, funciona e o header do celular sumiu.
- [ ] A `BottomNav` sumiu e não sobrou espaço morto embaixo do conteúdo.
- [ ] O conteúdo para de esticar: em 1920px ele fica centralizado, com no máximo 1280px.
- [ ] "+ Novo lançamento" no cabeçalho abre o quick-add; a tecla **N** também abre; **N** digitado dentro de um campo não abre nada.

### Celular (<1024px)
- [ ] A `BottomNav` continua com os 5 slots e o FAB central (agora em latão) e marca o destino ativo.
- [ ] O hub `/mais` continua listando as 6 entradas e todas navegam.
- [ ] O respiro acima do home indicator (safe-area) continua correto no app instalado.

### Rotas
- [ ] **Painel:** faixa de 3 indicadores (Disponível grande, Consolidado, Previsto) e três seções — *Fluxo*, *Para onde vai o dinheiro*, *A vencer*. No desktop são 2, 3 e 2 colunas; no celular, uma só, na mesma ordem.
- [ ] **Lançamentos:** a partir de ~768px o extrato é tabela (Descrição / Categoria / Valor, valores em mono alinhados à direita); abaixo disso o cabeçalho e a coluna de categoria somem e sobram duas colunas.
- [ ] **Contas:** Ativos e Cartões lado a lado a partir de ~768px.
- [ ] **Cartão (`/contas/[id]`):** indicadores no topo e faturas em tabela, com **régua dupla** antes de "Total em aberto".
- [ ] **Orçamento:** medidor em latão; estourado fica vermelho-quente com o chip "Estourado"; "Projeção acima" é chip neutro (sem amarelo em lugar nenhum).
- [ ] **Caixinhas:** cards com medidor; extrato interno com aporte/resgate no eixo frio/quente.
- [ ] **Categorias:** subcategoria é marcada por fio de indentação, não por caixa dentro de caixa.
- [ ] **Recorrências:** vira tabela a partir de ~768px.
- [ ] **Espaços:** cada espaço com o quadradinho da cor do `kind`, igual ao do seletor.
- [ ] **Perfil:** bloco único; "Sair" tem tratamento destrutivo (não é botão primário).
- [ ] **Login / Onboarding / Convite / Offline:** as quatro compartilham a mesma moldura centrada, com a marca em latão.

### Regressão
- [ ] Gráficos (projeção, donut, categoria no tempo) legíveis **nos dois temas**, com fatias vizinhas distinguíveis.
- [ ] Reload não pisca de tema em nenhuma combinação (Claro / Escuro / Sistema).
- [ ] PWA instalado continua instalável e a status bar acompanha a paleta nova.
- [ ] Offline: o banner "Sem conexão" agora é neutro (não amarelo) e continua aparecendo.
- [ ] Drill-down do donut continua abrindo o extrato filtrado; "Sem categoria" continua sem navegar.
```

- [ ] **Step 6: Commit**

```bash
git add README.md
git commit -m "docs(fase7): smoke test do redesign (dois temas, dois breakpoints, 15 rotas)"
```

---

## Notas de execução

**O que esta fase deliberadamente não faz** (spec §8): nada de comportamento, dados, action, schema ou migration; nenhuma tela nova; o `esbuild` low do `npm audit` fica; os minors deferidos das Fases 3–6 ficam, exceto os três que o redesign resolve naturalmente (botão azul em ação destrutiva → `btn-danger`; `zinc-*` → `bg-muted`; `ConfirmDialog` reavaliado ao restilizar — segue não sendo modal de verdade, e isso continua registrado como dívida).

**Quatro desvios da spec, todos deliberados e registrados no lugar onde importam:**
1. §3 diz "zero asserções de `R$` no DOM em todo `test/`" — há **uma** (`test/ui/sinkingFundManager.test.tsx:74-75`), atualizada na Task 8.
2. §7 sugere `matchMedia` stub para testar o `AppShell` — não se aplica: a responsividade é CSS puro, e jsdom não avalia media query. O contrato de breakpoint é asseverado na classe que o codifica (Tasks 2 e 6), com o porquê no comentário do teste. Introduzir JS medindo viewport só para o teste custaria flash de hidratação em produção.
3. §3 pede as escalas de raio no `@theme inline`. Elas vão num `@theme static` separado (Task 1): `inline` **não emite** a variável CSS, e `--radius-sm`/`--text-2xs` precisam existir como var porque o CSS cru do `@layer components` as usa. Só a cor precisa de `inline` — é ela que troca com `.dark`. Verificado no Tailwind 4.3.3 instalado: com `@theme static` as vars saem no `:root` e as utilidades (`text-2xs`, `rounded-md`) continuam sendo geradas.
4. §4 põe "KPIs lado a lado" no breakpoint `md`. A faixa de indicadores usa `sm:` (640px), que é o que a referência declara (`@media(min-width:640px)` no `.kpis`). Onde spec e referência divergem, a referência é a fonte da verdade.

**Ordem sugerida de revisão por task:** rodar o trio do gate, depois abrir a rota tocada nos dois temas e nos dois tamanhos. As Tasks 1 e 2 mudam as 15 rotas de uma vez — vale olhar duas ou três delas antes de seguir para a 3.
