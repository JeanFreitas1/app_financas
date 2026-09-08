// Etapa 04 do guia: espaços (criar QA, trocar, isolamento).
import { test, expect } from "@playwright/test";
import { novaSessao, anexarErros, criarConta, kpi, valorText, type Sessao } from "./helpers";

test.describe.serial("04 · espaços", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => { s = await novaSessao(browser); });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("04.1 tela Espaços lista Pessoal, membros, convidar e convites pendentes", async () => {
    const { page } = s;
    await page.goto("/mais/espacos");
    await expect(page.getByText("Seus espaços")).toBeVisible();
    await expect(page.locator("main").getByText("Pessoal", { exact: true })).toBeVisible();
    await expect(page.locator("main").getByText("OWNER").first()).toBeVisible();
    await expect(page.getByText("Membros")).toBeVisible();
    await expect(page.getByRole("button", { name: "Convidar" })).toBeVisible();
    await expect(page.getByText("Nenhum convite pendente.")).toBeVisible();
  });

  test("04.2 criar espaço QA (vira ativo e cai no Painel)", async () => {
    const { page } = s;
    // dado no Pessoal para provar o isolamento
    await criarConta(page, { name: "Conta Pessoal", type: "Conta corrente", opening: "100,00" });
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(10000));

    await page.goto("/mais/espacos");
    await page.getByLabel("Nome do novo espaço").fill("QA");
    await page.getByRole("button", { name: "Criar", exact: true }).click();
    // Comportamento do app (padrão Slack): o novo espaço vira ativo e redireciona ao Painel.
    // O guia diz só "QA entra na lista"; a lista é conferida em 04.4.
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: /QA/ })).toBeVisible();
  });

  test("04.3 em QA: painel zerado, sem contas, 10 categorias padrão", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(0));
    await expect(kpi(page, "Disponível")).toHaveText(valorText(0));

    await page.goto("/contas");
    await expect(page.getByText("Nenhuma conta ainda. Crie a primeira!")).toBeVisible();
    await page.goto("/mais/categorias");
    await expect(page.getByRole("button", { name: "editar" })).toHaveCount(10);
  });

  test("04.4 'Gerenciar espaços' no seletor leva à tela Espaços", async () => {
    const { page } = s;
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: /QA/ }).click();
    await page.getByRole("link", { name: "Gerenciar espaços" }).click();
    await expect(page).toHaveURL(/\/mais\/espacos$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Espaços");
    await expect(page.locator("main").getByText("QA", { exact: true })).toBeVisible();
    await expect(page.locator("main").getByText("Pessoal", { exact: true })).toBeVisible();
  });

  test("04.5 voltar ao Pessoal: dados intactos, nada do QA vazou", async () => {
    const { page } = s;
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: /QA/ }).click();
    await page.getByRole("button", { name: /^Pessoal/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(10000));
    await page.goto("/contas");
    await expect(page.getByText("Conta Pessoal")).toBeVisible();
  });

  test("04.6 convite gera caminho /invite/<token> em pendentes", async () => {
    const { page } = s;
    await page.goto("/mais/espacos");
    await page.getByLabel("E-mail do convidado").fill("convidado@financas.local");
    await page.getByRole("button", { name: "Convidar" }).click();
    await expect(page.getByText(/convidado@financas\.local → \/invite\//)).toBeVisible();
  });
});
