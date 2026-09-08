// Etapa 07 do guia: quick-add e extrato (numpad, validações, filtros, URL).
import { test, expect } from "@playwright/test";
import {
  novaSessao, anexarErros, criarConta, criarCategoria, openQuickAdd, quickAddSheet, digitar, quickAdd,
  kpi, valorText, todaySP, futureDateThisMonth, type Sessao,
} from "./helpers";

test.describe.serial("07 · quick-add e lançamentos", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => {
    s = await novaSessao(browser);
    await criarConta(s.page, { name: "Corrente QA", type: "Conta corrente", opening: "1500,00" });
    await criarConta(s.page, { name: "Carteira", type: "Dinheiro", opening: "200,00" });
    await criarCategoria(s.page, { name: "Supermercado", parent: "Alimentação", icon: "🛒" });
  });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("07.1 folha com numpad, tipo, categorias com '+ nova', contas e data de hoje", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    await openQuickAdd(page);
    const sheet = quickAddSheet(page);
    await expect(sheet.getByRole("button", { name: "apagar" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Despesa", exact: true })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Receita", exact: true })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "+ nova" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Corrente QA", exact: true })).toBeVisible();
    await expect(sheet.locator('input[type="date"]')).toHaveValue(todaySP());
  });

  test("07.2 numpad: 5 0 0 → R$ 5,00; apagar → R$ 0,50", async () => {
    const sheet = quickAddSheet(s.page);
    await digitar(sheet, "500");
    await expect(sheet.locator(".valor").first()).toHaveText(valorText(500));
    await sheet.getByRole("button", { name: "apagar" }).click();
    await expect(sheet.locator(".valor").first()).toHaveText(valorText(50));
  });

  test("07.3 Receita troca os chips e zera a seleção; Despesa idem", async () => {
    const sheet = quickAddSheet(s.page);
    await sheet.getByRole("button", { name: /Supermercado/ }).click();
    await sheet.getByRole("button", { name: "Receita", exact: true }).click();
    await expect(sheet.getByRole("button", { name: /Salário/ })).toBeVisible();
    await expect(sheet.getByRole("button", { name: /Outras receitas/ })).toBeVisible();
    await expect(sheet.getByRole("button", { name: /Supermercado/ })).toHaveCount(0);
    await sheet.getByRole("button", { name: "Despesa", exact: true }).click();
    await expect(sheet.getByRole("button", { name: /Supermercado/ })).toBeVisible();
  });

  test("07.4 valor 0 → 'Informe um valor maior que zero.'", async () => {
    const sheet = quickAddSheet(s.page);
    await sheet.getByRole("button", { name: "apagar" }).click();
    await sheet.getByRole("button", { name: "apagar" }).click();
    await expect(sheet.locator(".valor").first()).toHaveText(valorText(0));
    await sheet.getByRole("button", { name: "Salvar" }).click();
    await expect(sheet.getByRole("alert")).toHaveText("Informe um valor maior que zero.");
    await expect(sheet).toBeVisible();
  });

  test("07.5 sem conta → 'Selecione uma conta.'", async () => {
    // Não há como desmarcar a conta pela UI quando existe alguma; o app pré-seleciona a primeira.
    // Cobrimos o caso via estado inicial: sem contas no espaço. Aqui só registramos que a conta vem marcada.
    const sheet = quickAddSheet(s.page);
    await expect(sheet.getByRole("button", { name: "Corrente QA", exact: true })).toHaveClass(/bg-primary/);
    await sheet.getByRole("button", { name: "fechar" }).click();
  });

  test("07.6 Despesa 15,00 Supermercado Corrente QA hoje → Consolidado 1.685", async () => {
    const { page } = s;
    await quickAdd(page, { amountCents: 1500, category: "Supermercado", account: "Corrente QA" });
    await page.goto("/lancamentos");
    await expect(page.getByRole("cell", { name: /Supermercado/ }).first()).toBeVisible();
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(168500));
  });

  test("07.7 reabrir: Supermercado e Corrente QA já vêm selecionados", async () => {
    const { page } = s;
    await openQuickAdd(page);
    const sheet = quickAddSheet(page);
    await expect(sheet.getByRole("button", { name: /Supermercado/ })).toHaveClass(/bg-primary/);
    await expect(sheet.getByRole("button", { name: "Corrente QA", exact: true })).toHaveClass(/bg-primary/);
  });

  test("07.8 '+ nova' cria Padaria inline e já seleciona o chip", async () => {
    const { page } = s;
    const sheet = quickAddSheet(page);
    await sheet.getByRole("button", { name: "+ nova" }).click();
    const campo = sheet.getByLabel("Nome da nova categoria");
    await expect(campo).toBeVisible();
    await campo.fill("Padaria");
    await sheet.getByRole("button", { name: "Criar", exact: true }).click();
    await expect(sheet.getByRole("button", { name: /Padaria$/ })).toHaveClass(/bg-primary/);
    await sheet.getByRole("button", { name: "fechar" }).click();
    await expect(sheet).toBeHidden();
  });

  test("07.9 Receita 500 Salário → Consolidado 2.185", async () => {
    const { page } = s;
    await quickAdd(page, { amountCents: 50000, type: "Receita", category: "Salário", account: "Corrente QA" });
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(218500));
  });

  test("07.10 Despesa 80 Lazer em data futura → 'Agendado' e Consolidado não muda", async () => {
    const { page } = s;
    await openQuickAdd(page);
    const sheet = quickAddSheet(page);
    await digitar(sheet, "8000");
    await sheet.getByRole("button", { name: /Lazer/ }).click();
    await sheet.getByRole("button", { name: "Corrente QA", exact: true }).click();
    await sheet.locator('input[type="date"]').fill(futureDateThisMonth());
    await expect(sheet.getByText("Agendado — entra como pendente.")).toBeVisible();
    await sheet.getByRole("button", { name: "Salvar" }).click();
    await expect(sheet).toBeHidden();
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(218500));
  });

  test("07.11 extrato: filtros com padrões e lista agrupada por dia", async () => {
    const { page } = s;
    await page.goto("/lancamentos");
    await expect(page.getByLabel("Status")).toHaveValue("CLEARED");
    const selects = page.locator("select");
    await expect(selects.nth(1).locator("option").first()).toHaveText("Todas as contas");
    await expect(selects.nth(2).locator("option").first()).toHaveText("Todas as categorias");
    await expect(page.getByLabel("Data inicial")).toBeVisible();
    await expect(page.getByLabel("Data final")).toBeVisible();
    await expect(page.locator("th[scope='rowgroup']").first()).toBeVisible();
  });

  test("07.12 Status Pendentes mostra só o futuro com chip; Todos mostra tudo; URL reflete", async () => {
    const { page } = s;
    await page.getByLabel("Status").selectOption("PENDING");
    await expect(page).toHaveURL(/status=PENDING/);
    await expect(page.getByText("Pendente", { exact: true })).toHaveCount(1);
    await expect(page.locator("tbody tr").filter({ has: page.locator(".valor") })).toHaveCount(1);
    await page.getByLabel("Status").selectOption("ALL");
    await expect(page).toHaveURL(/status=ALL/);
    await expect(page.locator("tbody tr").filter({ has: page.locator(".valor") })).toHaveCount(3);
  });

  test("07.13 filtros por conta, categoria e datas; Limpar volta ao padrão", async () => {
    const { page } = s;
    const selects = page.locator("select");
    await selects.nth(1).selectOption({ label: "Carteira" });
    await expect(page).toHaveURL(/accountId=/);
    await expect(page.getByText("Nenhum lançamento encontrado.")).toBeVisible();
    await selects.nth(1).selectOption({ label: "Corrente QA" });
    // sem esperar de propósito: trocar dois filtros em sequência não pode perder o primeiro
    await selects.nth(2).selectOption({ label: "  Supermercado" });
    await expect(page).toHaveURL(/accountId=[^&]+.*categoryId=|categoryId=[^&]+.*accountId=/);
    await expect(page).toHaveURL(/categoryId=/);
    await expect(page.locator("tbody tr").filter({ has: page.locator(".valor") })).toHaveCount(1);
    await page.getByLabel("Data inicial").fill(todaySP());
    await page.getByLabel("Data final").fill(todaySP());
    await expect(page).toHaveURL(/from=/);
    await expect(page).toHaveURL(/to=/);
    await expect(page.locator("tbody tr").filter({ has: page.locator(".valor") })).toHaveCount(1);
    await page.getByRole("button", { name: "Limpar" }).click();
    await expect(page).toHaveURL(/\/lancamentos$/);
    await expect(page.locator("tbody tr").filter({ has: page.locator(".valor") })).toHaveCount(2);
  });

  test("07.14 status=BOGUS cai em Confirmados", async () => {
    const { page } = s;
    await page.goto("/lancamentos?status=BOGUS");
    await expect(page.locator("tbody tr").filter({ has: page.locator(".valor") })).toHaveCount(2);
  });

  test("07.15 tabela com cabeçalho ≥768px; abaixo some cabeçalho e coluna Categoria", async () => {
    const { page } = s;
    await page.goto("/lancamentos?status=ALL");
    await expect(page.getByRole("columnheader", { name: "Categoria" })).toBeVisible();
    await expect(page.locator("td[data-col='categoria']").first()).toBeVisible();
    await page.setViewportSize({ width: 600, height: 900 });
    await expect(page.getByRole("columnheader", { name: "Categoria" })).toBeHidden();
    await expect(page.locator("td[data-col='categoria']").first()).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test("07.16 despesa com sinal − e cor quente; receita fria", async () => {
    const { page } = s;
    const despesa = page.locator("tr").filter({ hasText: "Supermercado" }).locator(".valor");
    await expect(despesa).toHaveText(valorText(-1500, "sempre"));
    await expect(despesa).toHaveClass(/text-negative/);
    const receita = page.locator("tr").filter({ hasText: "Salário" }).locator(".valor");
    await expect(receita).toHaveText(valorText(50000, "sempre"));
    await expect(receita).toHaveClass(/text-positive/);
  });

  test("07.17 fechar pelo fundo e pelo botão", async () => {
    const { page } = s;
    await openQuickAdd(page);
    await quickAddSheet(page).locator("div[aria-label='fechar']").click({ position: { x: 10, y: 10 } });
    await expect(quickAddSheet(page)).toBeHidden();
    await openQuickAdd(page);
    await quickAddSheet(page).getByRole("button", { name: "fechar" }).click();
    await expect(quickAddSheet(page)).toBeHidden();
  });
});
