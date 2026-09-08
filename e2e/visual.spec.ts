// Screenshots de revisão visual (@visual): não roda na suíte padrão.
//   npm run e2e:visual
// Semeia um espaço com dados de todas as áreas e fotografa as telas nos dois temas e nos
// dois tamanhos. Saída: <tmp>/app-financas-e2e/shots/<tema>-<tamanho>-<tela>.png
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { test, expect } from "@playwright/test";
import {
  novaSessao, criarConta, criarCategoria, criarRecorrencia, criarCaixinha, quickAdd, diasDoCartao,
  futureDateThisMonth, type Sessao,
} from "./helpers";

const OUT = path.join(os.tmpdir(), "app-financas-e2e", "shots");
const TELAS: Array<[string, string]> = [
  ["painel", "/dashboard"], ["lancamentos", "/lancamentos?status=ALL"], ["contas", "/contas"],
  ["orcamento", "/mais/orcamento"], ["caixinhas", "/mais/caixinhas"], ["recorrencias", "/mais/recorrencias"],
  ["categorias", "/mais/categorias"], ["espacos", "/mais/espacos"], ["perfil", "/mais/perfil"],
];

test.describe.serial("revisão visual @visual", () => {
  let s: Sessao;
  test.beforeAll(async ({ browser }) => {
    fs.rmSync(OUT, { recursive: true, force: true });
    fs.mkdirSync(OUT, { recursive: true });
    s = await novaSessao(browser);
    const { page } = s;
    await criarConta(page, { name: "Nubank", type: "Conta corrente", opening: "4820,35" });
    await criarConta(page, { name: "Carteira", type: "Dinheiro", opening: "180,00" });
    const { closingDay, dueDay } = diasDoCartao();
    await criarConta(page, { name: "Cartão Inter", type: "Cartão de crédito", limit: "5000,00", closingDay, dueDay });
    await criarCategoria(page, { name: "Supermercado", parent: "Alimentação", icon: "🛒" });
    await page.goto("/dashboard");
    await quickAdd(page, { amountCents: 24790, category: "Supermercado", account: "Nubank" });
    await quickAdd(page, { amountCents: 4500, category: "Transporte", account: "Carteira" });
    await quickAdd(page, { amountCents: 650000, type: "Receita", category: "Salário", account: "Nubank" });
    await quickAdd(page, { amountCents: 12990, category: "Compras", account: "Cartão Inter" });
    await quickAdd(page, { amountCents: 89900, category: "Compras", account: "Cartão Inter", installments: "3×" });
    await quickAdd(page, { amountCents: 18000, category: "Lazer", account: "Nubank", date: futureDateThisMonth() });
    await criarRecorrencia(page, { name: "Aluguel", kind: "Fixa, confirmo", amount: "2100,00", account: "Nubank", category: "Moradia", day: 10 });
    await criarRecorrencia(page, { name: "Luz", kind: "Estimativa", amount: "230,00", account: "Nubank", category: "Contas", day: 15 });
    await criarCaixinha(page, { name: "IPVA", target: "1800,00", monthly: "150,00" });
    await page.goto("/mais/orcamento");
    for (const [cat, v] of [["Compras", "600,00"], ["Alimentação", "900,00"], ["Lazer", "150,00"]]) {
      await page.getByLabel(`Orçamento de ${cat}`).fill(v);
      await page.locator("li").filter({ has: page.getByLabel(`Orçamento de ${cat}`) }).getByRole("button", { name: "Salvar" }).click();
      await page.waitForTimeout(400);
    }
  });
  test.afterAll(async () => { await s.ctx.close(); });

  for (const tema of ["light", "dark"] as const) {
    for (const [tamanho, vp] of [["desktop", { width: 1366, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
      test(`${tema} ${tamanho}`, async () => {
        const { page } = s;
        await page.context().addCookies([{ name: "theme", value: tema, domain: "localhost", path: "/" }]);
        await page.setViewportSize(vp);
        for (const [nome, rota] of TELAS) {
          await page.goto(rota);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await page.waitForTimeout(1200);
          await page.screenshot({ path: path.join(OUT, `${tema}-${tamanho}-${nome}.png`), fullPage: tamanho === "desktop" });
        }
        // quick-add aberto
        await page.goto("/dashboard");
        if (tamanho === "desktop") await page.getByRole("button", { name: "+ Novo lançamento" }).click();
        else await page.getByRole("button", { name: "Adicionar lançamento" }).click();
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `${tema}-${tamanho}-quickadd.png`) });
        await page.keyboard.press("Escape");
        // cartão
        await page.goto("/contas");
        await page.getByRole("link", { name: "Faturas →" }).click();
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `${tema}-${tamanho}-cartao.png`), fullPage: tamanho === "desktop" });
        // login (sem sessão)
        const ctx2 = await page.context().browser()!.newContext({ viewport: vp });
        await ctx2.addCookies([{ name: "theme", value: tema, domain: "localhost", path: "/" }]);
        const p2 = await ctx2.newPage();
        await p2.goto("/login");
        await p2.waitForTimeout(300);
        await p2.screenshot({ path: path.join(OUT, `${tema}-${tamanho}-login.png`) });
        await ctx2.close();
      });
    }
  }
});
