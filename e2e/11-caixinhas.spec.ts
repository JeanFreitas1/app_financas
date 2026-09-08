// Etapa 11 do guia: caixinhas (reserva virtual que desconta do Disponível).
import { test, expect } from "@playwright/test";
import {
  novaSessao, anexarErros, criarConta, criarCaixinha, aceitarProximoDialogo,
  kpi, lerKpi, valorText, brl, type Sessao,
} from "./helpers";

test.describe.serial("11 · caixinhas", () => {
  let s: Sessao;
  let disponivel0 = 0;
  let consolidado0 = 0;
  test.beforeAll(async ({ browser }) => {
    s = await novaSessao(browser);
    await criarConta(s.page, { name: "Corrente QA", type: "Conta corrente", opening: "1500,00" });
    await s.page.goto("/dashboard");
    disponivel0 = await lerKpi(s.page, "Disponível");
    consolidado0 = await lerKpi(s.page, "Consolidado");
  });
  test.afterAll(async ({}, info) => { await anexarErros(s, info); await s.ctx.close(); });

  const card = (nome: string) => s.page.locator("li.bloco").filter({ has: s.page.getByRole("button", { name: `Extrato de ${nome}` }) });

  test("11.1 estado vazio", async () => {
    const { page } = s;
    await page.goto("/mais/caixinhas");
    await expect(page.getByRole("button", { name: "+ Nova caixinha" })).toBeVisible();
    await expect(page.getByText("Crie sua primeira caixinha para reservar dinheiro para custos como IPVA e seguro.")).toBeVisible();
  });

  test("11.2 IPVA meta 1.200 / mensal 100 → saldo 100; Disponível cai 100; Consolidado igual", async () => {
    const { page } = s;
    await criarCaixinha(page, { name: "IPVA", target: "1200,00", monthly: "100,00" });
    await expect(card("IPVA").locator(".meter")).toBeVisible();
    await expect(card("IPVA")).toContainText(brl(10000));
    await page.goto("/dashboard");
    await expect(kpi(page, "Disponível")).toHaveText(valorText(disponivel0 - 10000));
    await expect(page.getByText("após faturas e caixinhas")).toBeVisible();
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(consolidado0));
  });

  test("11.3 contribuir 50 → saldo 150; Disponível cai mais 50", async () => {
    const { page } = s;
    await page.goto("/mais/caixinhas");
    await card("IPVA").getByRole("button", { name: "Contribuir" }).click();
    await card("IPVA").getByLabel("Valor do aporte").fill("50,00");
    await card("IPVA").getByRole("button", { name: "Aportar" }).click();
    await expect(card("IPVA")).toContainText(brl(15000));
    await page.goto("/dashboard");
    await expect(kpi(page, "Disponível")).toHaveText(valorText(disponivel0 - 15000));
  });

  test("11.4 resgatar 999 → 'Saldo insuficiente na caixinha'", async () => {
    const { page } = s;
    await page.goto("/mais/caixinhas");
    await card("IPVA").getByRole("button", { name: "Resgatar" }).click();
    await card("IPVA").getByLabel("Valor do resgate").fill("999,00");
    await card("IPVA").getByRole("button", { name: "Resgatar" }).click();
    await expect(card("IPVA").getByRole("alert")).toContainText("Saldo insuficiente");
    await card("IPVA").getByRole("button", { name: "cancelar" }).click();
  });

  test("11.5 resgatar 30 → saldo 120; Disponível sobe 30", async () => {
    const { page } = s;
    await card("IPVA").getByRole("button", { name: "Resgatar" }).click();
    await card("IPVA").getByLabel("Valor do resgate").fill("30,00");
    await card("IPVA").getByRole("button", { name: "Resgatar" }).click();
    await expect(card("IPVA")).toContainText(brl(12000));
    await page.goto("/dashboard");
    await expect(kpi(page, "Disponível")).toHaveText(valorText(disponivel0 - 12000));
  });

  test("11.6 extrato de IPVA: Automática (mês), Aporte e Resgate nas cores; botão fechar", async () => {
    const { page } = s;
    await page.goto("/mais/caixinhas");
    await card("IPVA").getByRole("button", { name: "Extrato de IPVA" }).click();
    const dlg = page.getByRole("dialog", { name: "Extrato de IPVA" });
    await expect(dlg).toBeVisible();
    const auto = dlg.locator("li").filter({ hasText: "Automática" });
    await expect(auto).toContainText(/\w{3}\/\d{4}/);
    await expect(dlg.locator("li").filter({ hasText: "Aporte" }).locator(".valor")).toHaveClass(/text-positive/);
    await expect(dlg.locator("li").filter({ hasText: "Resgate" }).locator(".valor")).toHaveClass(/text-negative/);
    await dlg.getByRole("button", { name: "Fechar extrato" }).click();
    await expect(dlg).toBeHidden();
  });

  test("11.7 editar mensal para 0 → pausada", async () => {
    const { page } = s;
    await card("IPVA").getByRole("button", { name: "editar" }).click();
    const dlg = page.getByRole("dialog", { name: "Editar caixinha" });
    await dlg.getByLabel(/Contribuição mensal/).fill("0");
    await dlg.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(dlg).toBeHidden();
    await expect(card("IPVA")).toContainText("pausada");
  });

  test("11.8 Viagem meta 100 / mensal 100 / já tenho 100 → completa (100%)", async () => {
    const { page } = s;
    await criarCaixinha(page, { name: "Viagem", target: "100,00", monthly: "100,00", initial: "100,00" });
    await expect(card("Viagem")).toContainText("completa");
    await expect(card("Viagem")).toContainText(/R\$\s?100,00 \/ R\$\s?100,00/);
    await expect(card("Viagem").locator(".meter span")).toHaveAttribute("style", /width:\s*100%/);
  });

  test("11.9 excluir Viagem com confirmação; Disponível volta", async () => {
    const { page } = s;
    const msg = aceitarProximoDialogo(page);
    await card("Viagem").getByRole("button", { name: "Excluir Viagem" }).click();
    expect(await msg).toContain('Excluir a caixinha "Viagem"');
    await expect(card("Viagem")).toHaveCount(0);
    await page.goto("/dashboard");
    await expect(kpi(page, "Disponível")).toHaveText(valorText(disponivel0 - 12000));
  });

  test("11.10 Consolidado e projeção não mudaram", async () => {
    const { page } = s;
    await expect(kpi(page, "Consolidado")).toHaveText(valorText(consolidado0));
    await expect(page.getByText("12 meses")).toBeVisible();
  });
});
