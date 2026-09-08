// Etapa 09 do guia: cartão de crédito (fatura, parcelas, disponível, pagamento, edição).
import { test, expect } from "@playwright/test";
import {
  novaSessao, anexarErros, criarConta, openQuickAdd, quickAddSheet, digitar, quickAdd, diasDoCartao,
  kpi, lerKpi, valorText, brl, type Sessao,
} from "./helpers";

test.describe.serial("09 · cartão de crédito", () => {
  let s: Sessao;
  let disponivelAntes = 0;
  test.beforeAll(async ({ browser }) => {
    s = await novaSessao(browser);
    await criarConta(s.page, { name: "Corrente QA", type: "Conta corrente", opening: "1500,00" });
  });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("09.1 criar Cartão QA: campos de cartão, seção Cartões, Consolidado inalterado", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    disponivelAntes = await lerKpi(page, "Disponível");
    await page.goto("/contas");
    await page.getByRole("button", { name: "+ Nova conta" }).click();
    const dlg = page.getByRole("dialog", { name: "Nova conta" });
    await expect(dlg.getByLabel("Nome")).toBeFocused();
    await dlg.getByLabel("Tipo").selectOption({ label: "Cartão de crédito" });
    await expect(dlg.getByLabel("Limite do cartão")).toBeVisible();
    await expect(dlg.getByLabel("Dia de fechamento")).toBeVisible();
    await expect(dlg.getByLabel("Dia de vencimento")).toBeVisible();
    await expect(dlg.getByLabel("Saldo inicial")).toHaveCount(0);
    await dlg.getByRole("button", { name: "Fechar" }).click();

    const { closingDay, dueDay } = diasDoCartao();
    await criarConta(page, { name: "Cartão QA", type: "Cartão de crédito", limit: "5000,00", closingDay, dueDay });
    const cartoes = page.locator("section").filter({ hasText: "Cartões" }).first();
    await expect(cartoes.getByText("Cartão QA")).toBeVisible();
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(150000));
  });

  test("09.2 card do cartão: Fatura atual, Limite usado, Fecha em / Vence em, link Faturas", async () => {
    const { page } = s;
    await page.goto("/contas");
    const card = page.locator("li").filter({ hasText: "Cartão QA" });
    await expect(card).toContainText("Fatura atual");
    await expect(card).toContainText("Limite usado");
    await expect(card).toContainText(/Fecha em \d+d/);
    await expect(card).toContainText(/Vence em \d+d/);
    await expect(card.getByRole("link", { name: "Faturas →" })).toBeVisible();
  });

  test("09.3 quick-add no cartão mostra Parcelas; despesa 120 à vista", async () => {
    const { page } = s;
    await openQuickAdd(page);
    const sheet = quickAddSheet(page);
    await digitar(sheet, "12000");
    await sheet.getByRole("button", { name: /Compras/ }).click();
    await expect(sheet.getByLabel("Parcelas")).toHaveCount(0);
    await sheet.getByRole("button", { name: "Cartão QA", exact: true }).click();
    await expect(sheet.getByLabel("Parcelas")).toBeVisible();
    await expect(sheet.getByLabel("Parcelas").locator("option").first()).toHaveText("À vista");
    await sheet.getByRole("button", { name: "Salvar" }).click();
    await expect(sheet).toBeHidden();
  });

  test("09.4 página do cartão: indicadores, tabela de faturas, fatura Aberta com 120", async () => {
    const { page } = s;
    await page.goto("/contas");
    await page.getByRole("link", { name: "Faturas →" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cartão QA");
    await expect(page.getByText("Fatura atual")).toBeVisible();
    await expect(page.getByText("Fecha em")).toBeVisible();
    await expect(page.getByText("Vence em")).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Mês" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Fecha · vence · status" })).toBeVisible();
    const linhas = page.locator("tbody tr").filter({ hasText: "Aberta" });
    await expect(linhas).toHaveCount(1);
    await expect(linhas.locator(".valor")).toHaveText(valorText(-12000, "sempre"));
    await expect(page.getByText("Total em aberto")).toBeVisible();
  });

  test("09.5 compra 300 em 3× → três parcelas de 100 em meses consecutivos", async () => {
    const { page } = s;
    await quickAdd(page, { amountCents: 30000, category: "Compras", account: "Cartão QA", installments: "3×" });
    await page.reload();
    const faturas = page.locator("tbody tr").filter({ has: page.locator("span.chip") });
    await expect(faturas).toHaveCount(3);
    const meses = await faturas.locator("td:first-child").allTextContents();
    expect(new Set(meses).size).toBe(3);
    // a tabela lista do mês mais recente para o mais antigo; a ordem não importa aqui
    const valores = (await faturas.locator(".valor").allTextContents()).sort();
    expect(valores).toEqual([valorText(-10000, "sempre"), valorText(-10000, "sempre"), valorText(-22000, "sempre")].sort());
    await page.goto("/lancamentos");
    await expect(page.locator("tr").filter({ hasText: "Compras" })).toHaveCount(4);
    await expect(page.getByText("Pendente", { exact: true })).toHaveCount(0);
  });

  test("09.6 Painel: fatura em A vencer, Disponível desconta 220, limite usado 420", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    const faturas = page.locator("div.bloco").filter({ hasText: /^Faturas/ });
    await expect(faturas).toContainText("Cartão QA");
    await expect(kpi(page, "Disponível")).toHaveText(valorText(disponivelAntes - 22000));
    await page.goto("/contas");
    await expect(page.locator("li").filter({ hasText: "Cartão QA" })).toContainText(brl(42000));
  });

  test("09.7 pagar fatura com Corrente QA: diálogo, Paga, saldo cai 220, par de transferência", async () => {
    const { page } = s;
    await page.goto("/contas");
    await page.getByRole("link", { name: "Faturas →" }).click();
    // cada fatura em aberto tem o próprio "Pagar fatura": mira a do ciclo atual (R$ 220,00)
    const linhaAtual = page.locator("tbody tr").filter({ hasText: valorText(-22000, "sempre") });
    await linhaAtual.getByLabel("Conta de origem do pagamento").selectOption({ label: "Corrente QA" });
    await linhaAtual.getByRole("button", { name: "Pagar fatura" }).click();
    const dlg = page.getByRole("alertdialog", { name: "Pagar fatura" });
    await expect(dlg).toContainText(brl(22000));
    await dlg.getByRole("button", { name: "Pagar" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.locator("span.chip", { hasText: /^Paga$/ })).toHaveCount(1);

    await page.goto("/contas");
    await expect(page.locator("li").filter({ hasText: "Corrente QA" })).toContainText(valorText(150000 - 22000));
    await page.goto("/dashboard");
    await expect(kpi(page, "Disponível")).toHaveText(valorText(disponivelAntes - 22000));
    await page.goto("/lancamentos");
    const transf = page.locator("tr").filter({ hasText: /Pagamento|fatura/i });
    await expect(transf).toHaveCount(2);
  });

  test("09.8 editar cartão permite limite, fechamento e vencimento", async () => {
    const { page } = s;
    await page.goto("/contas");
    await page.locator("li").filter({ hasText: "Cartão QA" }).getByRole("button", { name: "Editar" }).click();
    const dlg = page.getByRole("dialog", { name: "Editar conta" });
    await expect(dlg.getByLabel("Limite do cartão")).toBeVisible();
    await expect(dlg.getByLabel("Dia de fechamento")).toBeVisible();
    await expect(dlg.getByLabel("Dia de vencimento")).toBeVisible();
    await dlg.getByLabel("Limite do cartão").fill("6000,00");
    await dlg.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.locator("li").filter({ hasText: "Cartão QA" })).toContainText(brl(600000));
  });
});
