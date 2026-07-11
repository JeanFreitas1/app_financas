import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { getUpcomingInvoices, cardDerivedWith } from "../../lib/data/cardInvoices";
import { todayInSP } from "../../lib/validation/_shared";

let WS_A = "";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
});

const DAY_MS = 86_400_000;

async function makeCard() {
  // closingDay=31 → qualquer dia de hoje cai no mês corrente (effClosing = último dia do mês)
  return withWorkspace(WS_A, (db) =>
    db.account.create({ data: { name: "Nubank", type: "CREDIT_CARD", closingDay: 31, dueDay: 10 } }),
  );
}

async function makeInvoice(
  accountId: string,
  month: string,
  closingDate: Date,
  dueDate: Date,
  status: "OPEN" | "CLOSED" | "PAID",
  amountCents: number,
) {
  const inv = await withWorkspace(WS_A, (db) =>
    db.cardInvoice.create({ data: { accountId, month, closingDate, dueDate, status } }),
  );
  await withWorkspace(WS_A, (db) =>
    db.transaction.create({
      data: { accountId, type: "EXPENSE", amountCents, date: closingDate, cardInvoiceId: inv.id },
    }),
  );
  return inv;
}

describe("getUpcomingInvoices (spec-mãe §9: 'a vencer')", () => {
  it("não retorna fatura CLOSED já vencida; retorna a que ainda vence", async () => {
    const card = await makeCard();
    const past = new Date(Date.now() - 10 * DAY_MS);
    const future = new Date(Date.now() + 10 * DAY_MS);

    const overdue = await makeInvoice(card.id, "2020-01", past, past, "CLOSED", 5000);
    const upcoming = await makeInvoice(card.id, "2020-02", past, future, "CLOSED", 7000);

    const rows = await getUpcomingInvoices(WS_A);
    expect(rows.find((r) => r.id === overdue.id)).toBeUndefined();
    const hit = rows.find((r) => r.id === upcoming.id);
    expect(hit).toBeDefined();
    expect(hit?.totalCents).toBe(7000);
  });
});

describe("cardDerivedWith — daysToClosing", () => {
  it("nunca fica negativo (0 = 'fecha hoje'), mesmo com closingDate no passado", async () => {
    const card = await makeCard();
    const month = todayInSP().slice(0, 7); // fatura do ciclo corrente
    const past = new Date(Date.now() - 5 * DAY_MS); // simula closingDay alterado depois da fatura criada
    const future = new Date(Date.now() + 20 * DAY_MS);
    await makeInvoice(card.id, month, past, future, "OPEN", 1000);

    const derived = await withWorkspace(WS_A, (db) =>
      cardDerivedWith(db, WS_A, [{ id: card.id, closingDay: 31, dueDay: 10 }]),
    );
    expect(derived.get(card.id)?.daysToClosing).toBe(0);
  });
});
