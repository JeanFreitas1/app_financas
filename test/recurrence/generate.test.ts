import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { generateDueOccurrences, generateDueOccurrencesWith } from "../../lib/recurrence/generate";
import { todayInSP } from "../../lib/validation/_shared";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

async function makeRule(data: Partial<{ autoPost: boolean; isEstimate: boolean; startDate: Date; frequency: "WEEKLY" | "MONTHLY" | "YEARLY"; dayOfMonth: number }>) {
  return withWorkspace(WS_A, async (db) => {
    const acc = await db.account.create({ data: { name: "Conta", type: "CHECKING" } });
    return db.recurringRule.create({
      data: {
        accountId: acc.id,
        type: "EXPENSE",
        name: "Aluguel",
        amountCents: 120000,
        frequency: data.frequency ?? "MONTHLY",
        dayOfMonth: data.dayOfMonth ?? 10,
        startDate: data.startDate ?? new Date(todayInSP() + "T12:00:00-03:00"),
        autoPost: data.autoPost ?? false,
        isEstimate: data.isEstimate ?? false,
      },
    });
  });
}

const countTx = (ruleId: string) =>
  withWorkspace(WS_A, (db) => db.transaction.count({ where: { recurringRuleId: ruleId } }));

describe("generateDueOccurrences", () => {
  it("materializa ~12 meses de ocorrências MONTHLY a partir de hoje", async () => {
    const rule = await makeRule({ frequency: "MONTHLY", dayOfMonth: 10 });
    await generateDueOccurrences(WS_A);
    const n = await countTx(rule.id);
    expect(n).toBeGreaterThanOrEqual(12);
    expect(n).toBeLessThanOrEqual(13);
  });

  it("é idempotente: rodar 2x não duplica", async () => {
    const rule = await makeRule({});
    await generateDueOccurrences(WS_A);
    const first = await countTx(rule.id);
    await generateDueOccurrences(WS_A);
    const second = await countTx(rule.id);
    expect(second).toBe(first);
  });

  it("FIXA_CONFIRMO (autoPost=false): todas as ocorrências ficam PENDING", async () => {
    const rule = await makeRule({ autoPost: false });
    await generateDueOccurrences(WS_A);
    const cleared = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: rule.id, status: "CLEARED" } }));
    expect(cleared).toBe(0);
  });

  it("ESTIMATIVA (isEstimate=true, autoPost=false): ocorrência vencida NÃO matura — segue PENDING", async () => {
    const rule = await makeRule({ autoPost: false, isEstimate: true });
    const yesterday = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() - 86_400_000);
    await withWorkspace(WS_A, (db) =>
      db.transaction.create({
        data: { accountId: rule.accountId, type: "EXPENSE", amountCents: 18000, date: yesterday, status: "PENDING", recurringRuleId: rule.id },
      }));
    await generateDueOccurrences(WS_A);
    const stillPending = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: rule.id, status: "PENDING", date: yesterday } }));
    expect(stillPending).toBe(1); // não-autoPost nunca é maturada automaticamente
  });

  it("maturação: ocorrência autoPost PENDING vencida vira CLEARED", async () => {
    const rule = await makeRule({ autoPost: true });
    // injeta manualmente uma ocorrência autoPost PENDING datada ONTEM
    const yesterday = new Date(new Date(todayInSP() + "T12:00:00-03:00").getTime() - 86_400_000);
    await withWorkspace(WS_A, (db) =>
      db.transaction.create({
        data: { accountId: rule.accountId, type: "EXPENSE", amountCents: 120000, date: yesterday, status: "PENDING", recurringRuleId: rule.id },
      }));
    await generateDueOccurrences(WS_A);
    const stillPendingPast = await withWorkspace(WS_A, (db) =>
      db.transaction.count({ where: { recurringRuleId: rule.id, status: "PENDING", date: yesterday } }));
    expect(stillPendingPast).toBe(0); // virou CLEARED
  });
});
