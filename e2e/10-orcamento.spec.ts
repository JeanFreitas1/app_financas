// Etapa 10 do guia: orçamento por categoria (medidor, Estourado, Projeção acima, remoção).
import { test, expect } from "@playwright/test";
import {
  novaSessao, anexarErros, criarConta, quickAdd, diasDoCartao, futureDateThisMonth, brl, type Sessao,
} from "./helpers";

test.describe.serial("10 · orçamento", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => {
    s = await novaSessao(browser);
    const { page } = s;
    await criarConta(page, { name: "Corrente QA", type: "Conta corrente", opening: "1500,00" });
    const { closingDay, dueDay } = diasDoCartao();
    await criarConta(page, { name: "Cartão QA", type: "Cartão de crédito", limit: "5000,00", closingDay, dueDay });
    await page.goto("/dashboard");
    await quickAdd(page, { amountCents: 12000, category: "Compras", account: "Cartão QA" });
    await quickAdd(page, { amountCents: 30000, category: "Compras", account: "Cartão QA", installments: "3×" });
    await quickAdd(page, { amountCents: 8000, category: "Lazer", account: "Corrente QA", date: futureDateThisMonth() });
  });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  const linha = (nome: string) => s.page.locator("li").filter({ has: s.page.getByLabel(`Orçamento de ${nome}`) });

  test("10.1 lista só categorias de despesa, cada uma com campo R$ e Salvar", async () => {
    const { page } = s;
    await page.goto("/mais/orcamento");
    await expect(page.getByLabel(/^Orçamento de /)).toHaveCount(8);
    await expect(page.getByLabel("Orçamento de Salário")).toHaveCount(0);
    await expect(page.getByLabel("Orçamento de Outras receitas")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Salvar" })).toHaveCount(8);
  });

  // Realizado do mês em Compras = 120 (à vista) + 100 (1ª parcela; as outras caem nos meses
  // seguintes) = R$ 220,00. O guia fala em 420 (isso é o limite usado do cartão, não o mês).
  test("10.2 Compras 500 → medidor 44% sem chip", async () => {
    const { page } = s;
    await linha("Compras").getByLabel("Orçamento de Compras").fill("500,00");
    await linha("Compras").getByRole("button", { name: "Salvar" }).click();
    const meter = linha("Compras").locator(".meter");
    await expect(meter).toBeVisible();
    await expect(meter).not.toHaveClass(/over/);
    await expect(meter.locator("span")).toHaveAttribute("style", /width:\s*44%/);
    await expect(linha("Compras").getByText("Estourado")).toHaveCount(0);
    await expect(linha("Compras")).toContainText(brl(22000));
  });

  test("10.3 Compras 200 → medidor vermelho e chip Estourado", async () => {
    const { page } = s;
    await linha("Compras").getByLabel("Orçamento de Compras").fill("200,00");
    await linha("Compras").getByRole("button", { name: "Salvar" }).click();
    await expect(linha("Compras").getByText("Estourado")).toBeVisible();
    await expect(linha("Compras").locator(".meter")).toHaveClass(/over/);
  });

  test("10.4 Lazer 50 → realizado 0, chip 'Projeção acima' pelos 80 pendentes", async () => {
    const { page } = s;
    await linha("Lazer").getByLabel("Orçamento de Lazer").fill("50,00");
    await linha("Lazer").getByRole("button", { name: "Salvar" }).click();
    await expect(linha("Lazer").getByText("Projeção acima")).toBeVisible();
    await expect(linha("Lazer")).toContainText(brl(0));
    await expect(linha("Lazer").getByText("Estourado")).toHaveCount(0);
  });

  test("10.5 Painel → Orçado × gasto com as mesmas barras e chips", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    const card = page.locator("div.bloco").filter({ hasText: "Orçado × gasto" });
    await expect(card.locator("li").filter({ hasText: "Compras" }).getByText("Estourado")).toBeVisible();
    await expect(card.locator("li").filter({ hasText: "Lazer" }).getByText("Projeção acima")).toBeVisible();
  });

  test("10.6 Categoria no tempo: seletor troca a categoria e desenha o gráfico", async () => {
    const { page } = s;
    const card = page.locator("div.bloco").filter({ hasText: "Categoria no tempo" });
    const sel = card.getByLabel("Categoria");
    await expect(sel).toBeVisible();
    await expect(card.locator("svg.recharts-surface")).toBeVisible();
    const opcoes = await sel.locator("option").allTextContents();
    expect(opcoes).toContain("Compras");
    await sel.selectOption({ label: "Compras" });
    await expect(card.locator("svg.recharts-surface")).toBeVisible();
  });

  test("10.7 apagar o valor de Lazer remove o orçamento", async () => {
    const { page } = s;
    await page.goto("/mais/orcamento");
    await linha("Lazer").getByLabel("Orçamento de Lazer").fill("0");
    await linha("Lazer").getByRole("button", { name: "Salvar" }).click();
    await expect(linha("Lazer").locator(".meter")).toHaveCount(0);
    await expect(linha("Lazer").getByText("Projeção acima")).toHaveCount(0);
  });
});
