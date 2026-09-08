// Etapas 12 e 13 do guia: painel completo (seções, donut, grade) e perfil/tema/sessão.
import { test, expect } from "@playwright/test";
import {
  novaSessao, anexarErros, criarConta, quickAdd, futureDateThisMonth, E2E_NOME, type Sessao,
} from "./helpers";

test.describe.serial("12 · painel completo", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => {
    s = await novaSessao(browser);
    const { page } = s;
    await criarConta(page, { name: "Corrente QA", type: "Conta corrente", opening: "1500,00" });
    await page.goto("/dashboard");
    await quickAdd(page, { amountCents: 1500, category: "Alimentação", account: "Corrente QA" });
    await quickAdd(page, { amountCents: 50000, type: "Receita", category: "Salário", account: "Corrente QA" });
    await quickAdd(page, { amountCents: 8000, category: "Lazer", account: "Corrente QA", date: futureDateThisMonth() });
  });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("12.1 faixa de 3 indicadores com Disponível em destaque", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    await expect(page.getByText("Disponível", { exact: true })).toBeVisible();
    await expect(page.getByText("após faturas e caixinhas")).toBeVisible();
    await expect(page.getByText("Consolidado", { exact: true })).toBeVisible();
    await expect(page.getByText("Previsto fim do mês", { exact: true })).toBeVisible();
    await expect(page.locator("div.bloco").filter({ hasText: /A confirmar/ })).toHaveCount(0);
  });

  test("12.2–12.4 seções Fluxo, Para onde vai o dinheiro e A vencer; grade no desktop, coluna no celular", async () => {
    const { page } = s;
    for (const t of ["Fluxo", "Para onde vai o dinheiro", "A vencer"]) await expect(page.getByText(t, { exact: true })).toBeVisible();
    const cards = {
      projecao: page.locator("div.bloco").filter({ hasText: "Projeção" }).first(),
      fluxo: page.locator("div.bloco").filter({ hasText: "Entradas e saídas" }),
      donut: page.locator("div.bloco").filter({ hasText: "Gastos por categoria" }),
      orcado: page.locator("div.bloco").filter({ hasText: "Orçado × gasto" }),
      tempo: page.locator("div.bloco").filter({ hasText: "Categoria no tempo" }),
      futuros: page.locator("div.bloco").filter({ hasText: "Lançamentos futuros" }),
      faturas: page.locator("div.bloco").filter({ hasText: /^Faturas/ }),
    };
    for (const c of Object.values(cards)) await expect(c).toBeVisible();
    await expect(cards.fluxo).toContainText("Entrada");
    await expect(cards.fluxo).toContainText("Saída");
    await expect(cards.fluxo).toContainText("Saldo do mês");

    const y = async (l: typeof cards.projecao) => (await l.boundingBox())!.y;
    expect(Math.abs((await y(cards.projecao)) - (await y(cards.fluxo)))).toBeLessThan(5);
    expect(Math.abs((await y(cards.donut)) - (await y(cards.orcado)))).toBeLessThan(5);
    expect(Math.abs((await y(cards.donut)) - (await y(cards.tempo)))).toBeLessThan(5);
    expect(Math.abs((await y(cards.futuros)) - (await y(cards.faturas)))).toBeLessThan(5);

    await page.setViewportSize({ width: 390, height: 844 });
    expect((await y(cards.fluxo))).toBeGreaterThan(await y(cards.projecao));
    expect((await y(cards.orcado))).toBeGreaterThan(await y(cards.donut));
    expect((await y(cards.tempo))).toBeGreaterThan(await y(cards.orcado));
    expect((await y(cards.faturas))).toBeGreaterThan(await y(cards.futuros));
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test("12.5 clicar numa linha do donut abre Lançamentos filtrado com Status Todos", async () => {
    const { page } = s;
    const donut = page.locator("div.bloco").filter({ hasText: "Gastos por categoria" });
    await donut.getByRole("button", { name: /Alimentação/ }).click();
    await expect(page).toHaveURL(/\/lancamentos\?categoryId=.+&status=ALL/);
    await expect(page.getByLabel("Status")).toHaveValue("ALL");
    await expect(page.locator("tr").filter({ hasText: "Alimentação" })).toHaveCount(1);
  });

  test("12.6 tooltip do donut aparece no hover (tema claro e escuro)", async () => {
    const { page } = s;
    for (const tema of ["light", "dark"]) {
      await page.context().addCookies([{ name: "theme", value: tema, domain: "localhost", path: "/" }]);
      await page.goto("/dashboard");
      await expect(page.locator("html")).toHaveClass(tema === "dark" ? /dark/ : /^(?!.*dark)/);
      // o <g> da fatia não é "hoverable" para o Playwright; mira um ponto do anel
      const pie = page.locator(".recharts-pie").first();
      await expect(pie).toBeVisible();
      const box = (await pie.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2 + 52, box.y + box.height / 2);
      await page.mouse.move(box.x + box.width / 2 + 53, box.y + box.height / 2 + 1);
      const donut = page.locator("div.bloco").filter({ hasText: "Gastos por categoria" });
      await expect(donut.locator(".recharts-tooltip-wrapper")).toBeVisible();
    }
    await page.context().addCookies([{ name: "theme", value: "system", domain: "localhost", path: "/" }]);
  });
});

test.describe.serial("13 · perfil, tema e sessão", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => { s = await novaSessao(browser); });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("13.1 perfil: nome, e-mail, Tema, Sessão com Sair destrutivo, versão", async () => {
    const { page } = s;
    await page.goto("/mais/perfil");
    await expect(page.getByText(E2E_NOME)).toBeVisible();
    await expect(page.getByText("e2e@financas.local")).toBeVisible();
    const tema = page.getByRole("radiogroup", { name: "Tema" });
    for (const t of ["Claro", "Escuro", "Sistema"]) await expect(tema.getByRole("radio", { name: t })).toBeVisible();
    const sair = page.getByRole("button", { name: "Sair" });
    await expect(sair).toHaveClass(/btn-danger/);
    await expect(sair).not.toHaveClass(/btn-primary/);
    await expect(page.getByText(/App Finanças v\d+\.\d+\.\d+/)).toBeVisible();
  });

  test("13.2 Escuro: escurece na hora e persiste após recarregar", async () => {
    const { page } = s;
    await page.getByRole("radio", { name: "Escuro" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.getByRole("radio", { name: "Escuro" })).toHaveAttribute("aria-checked", "true");
    // sem flash: o HTML já vem com a classe do servidor
    const html = await (await page.request.get("/mais/perfil")).text();
    expect(html).toMatch(/<html[^>]*class="[^"]*dark/);
  });

  test("13.3 Claro: idem", async () => {
    const { page } = s;
    await page.getByRole("radio", { name: "Claro" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    const html = await (await page.request.get("/mais/perfil")).text();
    expect(html).not.toMatch(/<html[^>]*class="[^"]*dark/);
  });

  test("13.4 Sistema segue o SO", async () => {
    const { page } = s;
    await page.getByRole("radio", { name: "Sistema" }).click();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("13.5 Sair volta ao login e /dashboard redireciona", async () => {
    const { page } = s;
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });
});
