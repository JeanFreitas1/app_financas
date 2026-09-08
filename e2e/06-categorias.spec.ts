// Etapa 06 do guia: árvore de categorias (criar, editar, promover a raiz, arquivar, excluir).
import { test, expect } from "@playwright/test";
import { novaSessao, anexarErros, criarCategoria, aceitarProximoDialogo, openQuickAdd, quickAddSheet, type Sessao } from "./helpers";

test.describe.serial("06 · categorias", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => { s = await novaSessao(browser); });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  const linha = (nome: string) => s.page.locator("li").filter({ has: s.page.getByText(nome, { exact: true }) });

  test("06.1 Despesas e Receitas com as 10 padrão e ações por linha", async () => {
    const { page } = s;
    await page.goto("/mais/categorias");
    await expect(page.getByRole("heading", { name: "Despesas" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Receitas" })).toBeVisible();
    await expect(page.getByRole("button", { name: "editar" })).toHaveCount(10);
    await expect(page.getByRole("button", { name: "arquivar" })).toHaveCount(10);
    await expect(page.getByRole("button", { name: "excluir" })).toHaveCount(10);
    await expect(linha("Alimentação")).toContainText("🍽️");
  });

  test("06.2–06.3 formulário inline; trocar o tipo recarrega os pais e volta para raiz", async () => {
    const { page } = s;
    await page.getByRole("button", { name: "+ Nova categoria" }).click();
    const form = page.locator("form").filter({ hasText: "Nova categoria" });
    await expect(form.getByLabel("Tipo")).toBeVisible();
    await expect(form.getByLabel("Nome")).toBeVisible();
    const pai = form.getByLabel("Categoria pai (opcional)");
    await expect(pai.locator("option").first()).toHaveText("— raiz —");
    await expect(pai.locator("option")).toHaveCount(9); // raiz + 8 despesas
    await expect(form.getByLabel("Ícone (emoji, opcional)")).toBeVisible();
    await expect(form.getByLabel("Cor")).toBeVisible();
    await expect(form.getByRole("button", { name: "Criar", exact: true })).toBeVisible();
    await expect(form.getByRole("button", { name: "Cancelar" })).toBeVisible();

    await pai.selectOption({ label: "Alimentação" });
    await form.getByLabel("Tipo").selectOption({ label: "Receita" });
    await expect(pai.locator("option")).toHaveCount(3); // raiz + 2 receitas
    await expect(pai).toHaveValue("");
    await form.getByLabel("Tipo").selectOption({ label: "Despesa" });
    await expect(pai.locator("option")).toHaveCount(9);
  });

  test("06.4 criar sem nome mostra erro no topo do formulário", async () => {
    const { page } = s;
    const form = page.locator("form").filter({ hasText: "Nova categoria" });
    // o input é required: o navegador bloqueia; forçamos o submit para bater na validação do servidor
    await form.getByLabel("Nome").evaluate((el: HTMLInputElement) => el.removeAttribute("required"));
    await form.getByRole("button", { name: "Criar", exact: true }).click();
    await expect(form.getByRole("alert")).toBeVisible();
    await form.getByRole("button", { name: "Cancelar" }).click();
  });

  test("06.5–06.6 Supermercado sob Alimentação (com fio) e Freela em Receitas", async () => {
    const { page } = s;
    await criarCategoria(page, { name: "Supermercado", parent: "Alimentação", icon: "🛒" });
    const li = linha("Supermercado");
    await expect(li).toContainText("🛒");
    // fio de indentação: um <span aria-hidden> de 1px antes do ícone
    await expect(li.locator("span.w-px")).toHaveCount(1);
    // vem logo depois de Alimentação
    const nomes = await page.locator("section").filter({ hasText: "Despesas" }).first().locator("li span.flex-1").allTextContents();
    expect(nomes.indexOf("Supermercado")).toBe(nomes.indexOf("Alimentação") + 1);

    await criarCategoria(page, { name: "Freela", type: "Receita" });
    const receitas = page.locator("section").filter({ hasText: "Receitas" }).first();
    await expect(receitas.getByText("Freela", { exact: true })).toBeVisible();
  });

  test("06.7 editar: promover Supermercado a raiz e devolver a Alimentação", async () => {
    const { page } = s;
    await linha("Supermercado").getByRole("button", { name: "editar" }).click();
    const dlg = page.getByRole("dialog", { name: "Editar categoria" });
    await expect(dlg.getByLabel("Nome")).toHaveValue("Supermercado");
    const pai = dlg.getByLabel("Categoria pai (opcional)");
    await expect(pai.locator("option", { hasText: "Supermercado" })).toHaveCount(0);
    await pai.selectOption({ label: "— raiz —" });
    await dlg.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(dlg).toBeHidden();
    await expect(linha("Supermercado").locator("span.w-px")).toHaveCount(0); // raiz: sem fio

    await linha("Supermercado").getByRole("button", { name: "editar" }).click();
    await page.getByRole("dialog", { name: "Editar categoria" }).getByLabel("Categoria pai (opcional)").selectOption({ label: "Alimentação" });
    await page.getByRole("dialog", { name: "Editar categoria" }).getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByRole("dialog", { name: "Editar categoria" })).toBeHidden();
    await expect(linha("Supermercado").locator("span.w-px")).toHaveCount(1); // voltou a ser filha (espera o refresh)
    const nomes = await page.locator("section").filter({ hasText: "Despesas" }).first().locator("li span.flex-1").allTextContents();
    expect(nomes.indexOf("Supermercado")).toBe(nomes.indexOf("Alimentação") + 1);
  });

  test("06.8 arquivar Freela: some da árvore e dos chips do quick-add", async () => {
    const { page } = s;
    const msg = aceitarProximoDialogo(page);
    await linha("Freela").getByRole("button", { name: "arquivar" }).click();
    expect(await msg).toContain("Arquivar esta categoria?");
    await expect(page.getByText("Freela", { exact: true })).toBeHidden();

    await openQuickAdd(page);
    const sheet = quickAddSheet(page);
    await sheet.getByRole("button", { name: "Receita", exact: true }).click();
    await expect(sheet.getByRole("button", { name: /Salário/ })).toBeVisible();
    await expect(sheet.getByRole("button", { name: /Freela/ })).toHaveCount(0);
    await sheet.getByRole("button", { name: "fechar" }).click();
  });

  test("06.9 criar Temp e excluir com diálogo permanente", async () => {
    const { page } = s;
    await criarCategoria(page, { name: "Temp" });
    const msg = aceitarProximoDialogo(page);
    await linha("Temp").getByRole("button", { name: "excluir" }).click();
    expect(await msg).toMatch(/Excluir "Temp"/);
    await expect(page.getByText("Temp", { exact: true })).toBeHidden();
  });

  test("06.10 (janela estreita) ações cabem na largura sem estourar", async () => {
    const { page } = s;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/mais/categorias");
    const li = linha("Alimentação");
    const box = await li.boundingBox();
    const btn = await li.getByRole("button", { name: "excluir" }).boundingBox();
    expect(btn && box && btn.x + btn.width <= box.x + box.width + 1).toBeTruthy();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 900 });
  });
});
