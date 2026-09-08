// Etapa 05 do guia: contas de ativo (criar, validar, editar, arquivar).
import { test, expect } from "@playwright/test";
import { novaSessao, anexarErros, criarConta, kpi, valorText, type Sessao } from "./helpers";

test.describe.serial("05 · contas", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => { s = await novaSessao(browser); });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("05.1 estado vazio", async () => {
    const { page } = s;
    await page.goto("/contas");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Contas");
    await expect(page.getByRole("button", { name: "+ Nova conta" })).toBeVisible();
    await expect(page.getByText("Nenhuma conta ainda. Crie a primeira!")).toBeVisible();
  });

  test("05.2–05.4 folha Nova conta: campos, validação de nome vazio, formatação do saldo", async () => {
    const { page } = s;
    await page.getByRole("button", { name: "+ Nova conta" }).click();
    const dlg = page.getByRole("dialog", { name: "Nova conta" });
    await expect(dlg.getByLabel("Nome")).toHaveAttribute("placeholder", "Ex: Nubank, Caixa...");
    const tipo = dlg.getByLabel("Tipo");
    await expect(tipo.locator("option")).toHaveText(["Conta corrente", "Poupança", "Dinheiro", "Cartão de crédito"]);
    await expect(dlg.getByLabel("Saldo inicial")).toBeVisible();

    // nome vazio: nada é criado e a folha continua aberta
    await dlg.getByRole("button", { name: "Criar conta" }).click();
    await page.waitForTimeout(500);
    await expect(dlg).toBeVisible();
    await expect(page.getByText("Nenhuma conta ainda. Crie a primeira!")).toBeVisible();

    await dlg.getByLabel("Saldo inicial").fill("1500,00");
    await expect(dlg.getByText(/= R\$\s?1\.500,00/)).toBeVisible();
    await dlg.getByRole("button", { name: "Fechar" }).click();
    await expect(dlg).toBeHidden();
  });

  test("05.5 criar Corrente QA com R$ 1.500,00 → Consolidado 1.500", async () => {
    const { page } = s;
    await criarConta(page, { name: "Corrente QA", type: "Conta corrente", opening: "1500,00" });
    await expect(page.getByText("Ativos")).toBeVisible();
    await expect(page.locator("li").filter({ hasText: "Corrente QA" })).toContainText(valorText(150000));
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(150000));
  });

  test("05.6 criar Carteira QA (Dinheiro, R$ 200) → Consolidado 1.700", async () => {
    const { page } = s;
    await criarConta(page, { name: "Carteira QA", type: "Dinheiro", opening: "200,00" });
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(170000));
  });

  test("05.7 editar: folha só com Nome; renomear para Carteira", async () => {
    const { page } = s;
    await page.goto("/contas");
    await page.locator("li").filter({ hasText: "Carteira QA" }).getByRole("button", { name: "Editar" }).click();
    const dlg = page.getByRole("dialog", { name: "Editar conta" });
    await expect(dlg.getByLabel("Nome")).toHaveValue("Carteira QA");
    await expect(dlg.getByLabel("Tipo")).toHaveCount(0);
    await expect(dlg.getByLabel("Saldo inicial")).toHaveCount(0);
    await dlg.getByLabel("Nome").fill("Carteira");
    await dlg.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText("Carteira", { exact: true })).toBeVisible();
  });

  test("05.8–05.9 arquivar Carteira com diálogo do app; Arquivadas (1); Consolidado mantém 1.700", async () => {
    const { page } = s;
    await page.locator("li").filter({ hasText: "Carteira" }).getByRole("button", { name: "Arquivar" }).click();
    const dlg = page.getByRole("alertdialog", { name: "Arquivar conta" });
    await expect(dlg).toContainText("Ela ficará oculta da lista principal.");
    await dlg.getByRole("button", { name: "Arquivar" }).click();
    await expect(dlg).toBeHidden();

    const arquivadas = page.getByText("Arquivadas (1)");
    await expect(arquivadas).toBeVisible();
    await arquivadas.click();
    const item = page.locator("li").filter({ hasText: "Carteira" });
    await expect(item.getByText("Arquivada")).toBeVisible();
    await expect(item.getByRole("button", { name: "Editar" })).toHaveCount(0);

    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(170000));
  });

  test("05.10 a partir de 768px Ativos e Cartões ficam lado a lado", async () => {
    const { page } = s;
    await criarConta(page, { name: "Cartão X", type: "Cartão de crédito", limit: "1000,00", closingDay: 10, dueDay: 17 });
    const ativos = page.locator("section").filter({ hasText: "Ativos" }).first();
    const cartoes = page.locator("section").filter({ hasText: "Cartões" }).first();
    const a = await ativos.boundingBox();
    const c = await cartoes.boundingBox();
    expect(a && c && Math.abs(a.y - c.y) < 5).toBeTruthy();

    await page.setViewportSize({ width: 600, height: 900 });
    const a2 = await ativos.boundingBox();
    const c2 = await cartoes.boundingBox();
    expect(a2 && c2 && c2.y > a2.y + a2.height - 1).toBeTruthy();
    await page.setViewportSize({ width: 1280, height: 900 });
  });
});
