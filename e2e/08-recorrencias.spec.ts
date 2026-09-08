// Etapa 08 do guia: recorrências e projeção (tipos, vencimento hoje, banner A confirmar, exclusão).
import { test, expect } from "@playwright/test";
import {
  novaSessao, anexarErros, criarConta, criarRecorrencia, aceitarProximoDialogo,
  kpi, lerKpi, valorText, dayOfMonthSP, type Sessao,
} from "./helpers";

test.describe.serial("08 · recorrências", () => {
  let s: Sessao;
  let consolidadoAntes = 0;
  test.beforeAll(async ({ browser }) => {
    s = await novaSessao(browser);
    await criarConta(s.page, { name: "Corrente QA", type: "Conta corrente", opening: "1500,00" });
  });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  test("08.1 estado vazio", async () => {
    const { page } = s;
    await page.goto("/mais/recorrencias");
    await expect(page.getByRole("button", { name: "+ Nova recorrência" })).toBeVisible();
    await expect(page.getByText("Nenhuma recorrência ainda.")).toBeVisible();
  });

  test("08.2–08.4 Aluguel (Fixa), Salário (Automática), Luz (Estimativa)", async () => {
    const { page } = s;
    await criarRecorrencia(page, { name: "Aluguel", kind: "Fixa, confirmo", amount: "1200,00", account: "Corrente QA", category: "Moradia", day: 10 });
    await expect(page.locator("tr").filter({ hasText: "Aluguel" })).toContainText("Fixa, confirmo · Mensal (dia 10)");
    await criarRecorrencia(page, { name: "Salário", type: "Receita", kind: "Automática", amount: "3000,00", account: "Corrente QA", category: "Salário", day: 5 });
    await criarRecorrencia(page, { name: "Luz", kind: "Estimativa", amount: "200,00", account: "Corrente QA", category: "Contas", day: 15 });
    await expect(page.locator("tbody tr")).toHaveCount(3);
  });

  test("08.5 lista vira tabela com Nome / Regra / Valor / Ação a partir de 768px", async () => {
    const { page } = s;
    for (const h of ["Nome", "Regra", "Valor", "Ação"]) await expect(page.getByRole("columnheader", { name: h })).toBeVisible();
    await page.setViewportSize({ width: 600, height: 900 });
    await expect(page.getByRole("columnheader", { name: "Regra" })).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test("08.6 Painel: previsto, projeção e lançamentos futuros", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    await expect(kpi(page, "Previsto fim do mês")).toBeVisible();
    await expect(page.getByText("12 meses")).toBeVisible();
    const futuros = page.locator("div.bloco").filter({ hasText: "Lançamentos futuros" });
    await expect(futuros.getByText("Nada a vencer nos próximos 30 dias.")).toHaveCount(0);
    await expect(futuros.locator("li").first()).toBeVisible();
    consolidadoAntes = await lerKpi(page, "Consolidado");
  });

  test("08.7 Lançamentos → Pendentes lista as ocorrências geradas", async () => {
    const { page } = s;
    await page.goto("/lancamentos?status=PENDING");
    await expect(page.getByText("Pendente", { exact: true }).first()).toBeVisible();
  });

  test("08.8 Internet (estimativa, hoje) vai ao banner; Bônus (automática, hoje) entra sozinho", async () => {
    const { page } = s;
    const hoje = dayOfMonthSP();
    await criarRecorrencia(page, { name: "Internet", kind: "Estimativa", amount: "50,00", account: "Corrente QA", category: "Contas", day: hoje });
    await criarRecorrencia(page, { name: "Bônus", type: "Receita", kind: "Automática", amount: "100,00", account: "Corrente QA", category: "Outras receitas", day: hoje });
    await page.goto("/dashboard");
    const banner = page.locator("div.bloco").filter({ hasText: "A confirmar (1)" });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Internet");
    await expect(banner).not.toContainText("Bônus");
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(consolidadoAntes + 10000));
    await page.goto("/lancamentos");
    await expect(page.locator("div.bloco").filter({ hasText: "A confirmar (1)" })).toBeVisible();
  });

  test("08.9 confirmar Internet com 55,00 pelo banner", async () => {
    const { page } = s;
    await page.goto("/dashboard");
    const banner = page.locator("div.bloco").filter({ hasText: "A confirmar (1)" });
    await banner.getByLabel("Valor de Internet").fill("55,00");
    await banner.getByRole("button", { name: "Confirmar", exact: true }).click();
    await expect(page.locator("div.bloco").filter({ hasText: /A confirmar/ })).toHaveCount(0);
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(consolidadoAntes + 10000 - 5500));
    await page.goto("/lancamentos");
    const linha = page.locator("tr").filter({ hasText: "Internet" });
    await expect(linha.locator(".valor")).toHaveText(valorText(-5500, "sempre"));
    await expect(linha.getByText("Pendente")).toHaveCount(0);
  });

  test("08.10 excluir Internet e Bônus: pendentes somem, confirmados ficam", async () => {
    const { page } = s;
    await page.goto("/mais/recorrencias");
    for (const nome of ["Internet", "Bônus"]) {
      const msg = aceitarProximoDialogo(page);
      await page.getByRole("button", { name: `Excluir ${nome}` }).click();
      expect(await msg).toContain("Excluir esta recorrência?");
      await expect(page.locator("tr").filter({ hasText: nome })).toHaveCount(0);
    }
    await page.goto("/lancamentos?status=ALL");
    await expect(page.locator("tr").filter({ hasText: "Internet" })).toHaveCount(1);
    await expect(page.locator("tr").filter({ hasText: "Bônus" })).toHaveCount(1);
    await expect(page.locator("tr").filter({ hasText: "Aluguel" }).first()).toBeVisible();
  });
});
