// Helpers de UI para os specs. Seletores por papel/texto, nunca por classe de estilo.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { resetE2EUser, loggedInContext, E2E_NOME } from "./session";
export { E2E_NOME };

// ---------------------------------------------------------------------------
// Datas (fuso de São Paulo, igual ao app)
// ---------------------------------------------------------------------------
export function todaySP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Data futura ainda no mês atual (ou amanhã, se hoje for o último dia). */
export function futureDateThisMonth(): string {
  const hoje = todaySP();
  const cand = addDays(hoje, 5);
  return cand.slice(0, 7) === hoje.slice(0, 7) ? cand : addDays(hoje, 1);
}
export function dayOfMonthSP(): number {
  return Number(todaySP().slice(8, 10));
}

// ---------------------------------------------------------------------------
// Dinheiro
// ---------------------------------------------------------------------------
const NBSP = " ";
export function formatCents(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}
/** Texto como o <Valor> renderiza: "R$1.500,00" ou "−R$15,00" (sinal auto). */
export function valorText(cents: number, sinal: "auto" | "sempre" = "auto"): string {
  const abs = formatCents(Math.abs(cents)).replace(NBSP, "").replace(" ", "");
  const prefixo = cents < 0 ? "−" : sinal === "sempre" ? "+" : "";
  return prefixo + abs;
}
/** Regex tolerante a espaço/NBSP para textos com formatCents (ex.: "R$ 1.500,00"). */
export function brl(cents: number): RegExp {
  const s = formatCents(cents).replace(NBSP, " ").replace(/[.$()]/g, (m) => "\\" + m);
  return new RegExp(s.replace(" ", "[\\s ]?"));
}

// ---------------------------------------------------------------------------
// Sessão / página
// ---------------------------------------------------------------------------
export interface Sessao { ctx: BrowserContext; page: Page; userId: string; workspaceId: string; erros: string[] }

export async function novaSessao(browser: Browser, opts?: Parameters<Browser["newContext"]>[0]): Promise<Sessao> {
  const { userId, workspaceId } = await resetE2EUser();
  const ctx = await loggedInContext(browser, userId, opts);
  const page = await ctx.newPage();
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") erros.push(`console.error: ${m.text()}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) erros.push(`HTTP ${r.status()}: ${r.request().method()} ${r.url()}`);
  });
  return { ctx, page, userId, workspaceId, erros };
}

/** Anexa os erros de console coletados ao relatório do teste (não falha o teste). */
export async function anexarErros(s: Sessao, info: TestInfo) {
  if (s.erros.length === 0) return;
  const body = s.erros.join("\n");
  await info.attach("console-errors", { body, contentType: "text/plain" });
  // também acumula em <tmp>/app-financas-e2e/console-errors.log, para leitura rápida
  const dir = path.join(os.tmpdir(), "app-financas-e2e");
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, "console-errors.log"), `\n## ${info.titlePath.join(" › ")}\n${body}\n`);
}

// ---------------------------------------------------------------------------
// Painel (KPIs)
// ---------------------------------------------------------------------------
export function kpi(page: Page, label: "Disponível" | "Consolidado" | "Previsto fim do mês"): Locator {
  return page
    .locator("span.mlabel", { hasText: new RegExp(`^${label}$`) })
    .locator("xpath=following-sibling::span[contains(@class,'valor')][1]");
}
export async function lerKpi(page: Page, label: Parameters<typeof kpi>[1]): Promise<number> {
  const t = (await kpi(page, label).textContent()) ?? "";
  const neg = t.includes("−") || t.includes("-");
  const n = Number(t.replace(/[^\d,]/g, "").replace(",", "."));
  return Math.round(n * 100) * (neg ? -1 : 1);
}

// ---------------------------------------------------------------------------
// Quick-add
// ---------------------------------------------------------------------------
export function quickAddSheet(page: Page): Locator {
  return page.locator("div.fixed.inset-0").filter({ has: page.getByRole("button", { name: "apagar" }) });
}
export async function openQuickAdd(page: Page) {
  await page.getByRole("button", { name: "+ Novo lançamento" }).click();
  await expect(quickAddSheet(page)).toBeVisible();
}
export async function digitar(sheet: Locator, digits: string) {
  for (const d of digits) await sheet.getByRole("button", { name: d, exact: true }).click();
}
export interface QuickAddArgs {
  amountCents: number;
  type?: "Despesa" | "Receita";
  category?: string;
  account: string;
  date?: string;
  installments?: string; // "À vista" | "3×"
}
export async function quickAdd(page: Page, a: QuickAddArgs) {
  await openQuickAdd(page);
  const sheet = quickAddSheet(page);
  await digitar(sheet, String(a.amountCents));
  if (a.type) await sheet.getByRole("button", { name: a.type, exact: true }).click();
  if (a.category) await sheet.getByRole("button", { name: new RegExp(`${a.category}$`) }).click();
  await sheet.getByRole("button", { name: a.account, exact: true }).click();
  if (a.installments) await sheet.getByLabel("Parcelas").selectOption({ label: a.installments });
  if (a.date) await sheet.locator('input[type="date"]').fill(a.date);
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(sheet).toBeHidden();
}

// ---------------------------------------------------------------------------
// Contas
// ---------------------------------------------------------------------------
export interface ContaArgs {
  name: string;
  type: "Conta corrente" | "Poupança" | "Dinheiro" | "Cartão de crédito";
  opening?: string;
  limit?: string;
  closingDay?: number;
  dueDay?: number;
}
export async function criarConta(page: Page, c: ContaArgs) {
  if (!page.url().endsWith("/contas")) await page.goto("/contas");
  await page.getByRole("button", { name: "+ Nova conta" }).click();
  const dlg = page.getByRole("dialog", { name: "Nova conta" });
  // a folha foca o Nome com um setTimeout(50ms): esperar o foco evita que ele roube
  // o texto de um campo preenchido logo depois
  await expect(dlg.getByLabel("Nome")).toBeFocused();
  await dlg.getByLabel("Nome").fill(c.name);
  await dlg.getByLabel("Tipo").selectOption({ label: c.type });
  if (c.opening) await dlg.getByLabel("Saldo inicial").fill(c.opening);
  if (c.limit) await dlg.getByLabel("Limite do cartão").fill(c.limit);
  if (c.closingDay) await dlg.getByLabel("Dia de fechamento").fill(String(c.closingDay));
  if (c.dueDay) await dlg.getByLabel("Dia de vencimento").fill(String(c.dueDay));
  await dlg.getByRole("button", { name: "Criar conta" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText(c.name, { exact: true })).toBeVisible();
}

/** Cartão com fechamento = hoje+3 (máx. 28) e vencimento = fechamento+7 (dando a volta). */
export function diasDoCartao() {
  const closingDay = Math.min(dayOfMonthSP() + 3, 28);
  const dueDay = ((closingDay + 7 - 1) % 28) + 1;
  return { closingDay, dueDay };
}

// ---------------------------------------------------------------------------
// Categorias
// ---------------------------------------------------------------------------
export interface CategoriaArgs { name: string; type?: "Despesa" | "Receita"; parent?: string; icon?: string }
export async function criarCategoria(page: Page, c: CategoriaArgs) {
  if (!page.url().endsWith("/mais/categorias")) await page.goto("/mais/categorias");
  await page.getByRole("button", { name: "+ Nova categoria" }).click();
  const form = page.locator("form").filter({ hasText: "Nova categoria" });
  if (c.type) await form.getByLabel("Tipo").selectOption({ label: c.type });
  await form.getByLabel("Nome").fill(c.name);
  if (c.parent) await form.getByLabel("Categoria pai (opcional)").selectOption({ label: c.parent });
  if (c.icon) await form.getByLabel("Ícone (emoji, opcional)").fill(c.icon);
  await form.getByRole("button", { name: "Criar", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText(c.name, { exact: true })).toBeVisible();
}

// ---------------------------------------------------------------------------
// Recorrências
// ---------------------------------------------------------------------------
export interface RegraArgs {
  name: string;
  type?: "Despesa" | "Receita";
  kind: "Automática" | "Fixa, confirmo" | "Estimativa";
  amount: string;
  account: string;
  category?: string;
  day: number;
  start?: string;
}
export async function criarRecorrencia(page: Page, r: RegraArgs) {
  if (!page.url().endsWith("/mais/recorrencias")) await page.goto("/mais/recorrencias");
  await page.getByRole("button", { name: "+ Nova recorrência" }).click();
  const form = page.locator("div.bloco").filter({ has: page.getByPlaceholder("Nome (ex: Aluguel)") });
  // o formulário guarda o tipo da regra anterior: sempre marcar explicitamente
  await form.getByRole("button", { name: r.type ?? "Despesa", exact: true }).click();
  await form.getByLabel(r.kind).check();
  await form.getByPlaceholder("Nome (ex: Aluguel)").fill(r.name);
  await form.getByPlaceholder("Valor (R$) ex: 1234,56").fill(r.amount);
  const selects = form.locator("select");
  await selects.nth(0).selectOption({ label: r.account });
  if (r.category) await selects.nth(1).selectOption({ label: r.category });
  await selects.nth(2).selectOption({ label: "Mensal" });
  await form.getByLabel("Dia do mês").fill(String(r.day));
  if (r.start) await form.getByLabel("Início").fill(r.start);
  await form.getByRole("button", { name: "Salvar recorrência" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole("cell", { name: r.name, exact: true })).toBeVisible();
}

// ---------------------------------------------------------------------------
// Caixinhas
// ---------------------------------------------------------------------------
export interface CaixinhaArgs { name: string; target: string; monthly: string; initial?: string }
export async function criarCaixinha(page: Page, c: CaixinhaArgs) {
  if (!page.url().endsWith("/mais/caixinhas")) await page.goto("/mais/caixinhas");
  await page.getByRole("button", { name: "+ Nova caixinha" }).click();
  const dlg = page.getByRole("dialog", { name: "Nova caixinha" });
  await dlg.getByLabel("Nome").fill(c.name);
  await dlg.getByLabel("Meta (R$)").fill(c.target);
  await dlg.getByLabel(/Contribuição mensal/).fill(c.monthly);
  if (c.initial) await dlg.getByLabel(/Já tenho guardado/).fill(c.initial);
  await dlg.getByRole("button", { name: "Criar caixinha" }).click();
  await expect(dlg).toBeHidden();
}

/** Aceita o próximo confirm()/alert() nativo e devolve a mensagem. */
export function aceitarProximoDialogo(page: Page): Promise<string> {
  return new Promise((resolve) => {
    page.once("dialog", async (d) => {
      const msg = d.message();
      await d.accept();
      resolve(msg);
    });
  });
}
