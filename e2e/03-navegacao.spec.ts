// Etapa 03 do guia: layout e navegação (sidebar no desktop, barra inferior no celular).
import { test, expect } from "@playwright/test";
import { novaSessao, anexarErros, quickAddSheet, type Sessao } from "./helpers";

const DESTINOS = [
  ["Painel", "/dashboard"], ["Lançamentos", "/lancamentos"], ["Contas", "/contas"],
  ["Orçamento", "/mais/orcamento"], ["Caixinhas", "/mais/caixinhas"], ["Recorrências", "/mais/recorrencias"],
  ["Categorias", "/mais/categorias"], ["Espaços", "/mais/espacos"], ["Perfil", "/mais/perfil"],
] as const;

test.describe.serial("03 · navegação desktop", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => { s = await novaSessao(browser); });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("03.1 sidebar com seletor, seções e rodapé; sem 'Mais' nem barra inferior", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    const sidebar = page.getByRole("navigation", { name: "Navegação principal" });
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole("button", { name: /Pessoal/ })).toBeVisible();
    await expect(sidebar.getByText("Principal")).toBeVisible();
    await expect(sidebar.getByText("Planejamento")).toBeVisible();
    for (const [label] of DESTINOS) await expect(sidebar.getByRole("link", { name: label })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Mais" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Navegação rápida" })).toBeHidden();
  });

  test("03.2 navegar pelos 9 destinos marca o item ativo", async () => {
    const { page } = s;
    const sidebar = page.getByRole("navigation", { name: "Navegação principal" });
    for (const [label, href] of DESTINOS) {
      await sidebar.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(new RegExp(href + "$"));
      await expect(sidebar.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(label);
    }
  });

  test("03.3 em 1920px o conteúdo fica limitado a 1280px", async () => {
    const { page } = s;
    await page.setViewportSize({ width: 1920, height: 1000 });
    await page.goto("/dashboard");
    const main = page.locator("main");
    const box = await main.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(1280);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test("03.4 quick-add abre pelo botão e pela tecla N; N dentro de um campo não abre", async () => {
    const { page } = s;
    await page.goto("/lancamentos");
    await page.getByRole("button", { name: "+ Novo lançamento" }).click();
    await expect(quickAddSheet(page)).toBeVisible();
    await quickAddSheet(page).getByRole("button", { name: "fechar" }).click();
    await expect(quickAddSheet(page)).toBeHidden();

    await page.keyboard.press("n");
    await expect(quickAddSheet(page)).toBeVisible();
    await quickAddSheet(page).getByRole("button", { name: "fechar" }).click();
    await expect(quickAddSheet(page)).toBeHidden();

    await page.getByLabel("Data inicial").focus();
    await page.keyboard.press("n");
    await page.waitForTimeout(300);
    await expect(quickAddSheet(page)).toBeHidden();
  });
});

test.describe.serial("03 · navegação celular @mobile", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }, info) => { s = await novaSessao(browser, info.project.use); });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("03.5 header com seletor + barra inferior com 5 slots e destino ativo", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    await expect(page.getByRole("navigation", { name: "Navegação principal" })).toBeHidden();
    await expect(page.locator("header").getByRole("button", { name: /Pessoal/ })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Navegação rápida" });
    await expect(nav).toBeVisible();
    for (const l of ["Início", "Lançamentos", "Contas", "Mais"]) await expect(nav.getByRole("link", { name: l })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Adicionar lançamento" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Início" })).toHaveAttribute("aria-current", "page");
  });

  test("03.6 hub Mais com 6 entradas que navegam", async () => {
    const { page } = s;
    await page.getByRole("navigation", { name: "Navegação rápida" }).getByRole("link", { name: "Mais" }).click();
    await expect(page).toHaveURL(/\/mais$/);
    const hub = page.locator("main");
    const entradas = ["Orçamento", "Caixinhas", "Recorrências", "Categorias", "Espaços", "Perfil"];
    await expect(hub.getByRole("link")).toHaveCount(6);
    for (const e of entradas) {
      await page.goto("/mais");
      await hub.getByRole("link", { name: e }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(e);
    }
  });

  test("03.7 o + central abre o quick-add como folha", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Adicionar lançamento" }).click();
    await expect(quickAddSheet(page)).toBeVisible();
    await quickAddSheet(page).getByRole("button", { name: "fechar" }).click();
    await expect(quickAddSheet(page)).toBeHidden();
  });
});
