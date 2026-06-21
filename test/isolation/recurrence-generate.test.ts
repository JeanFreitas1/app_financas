import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A, WS_B } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { generateDueOccurrences } from "../../lib/recurrence/generate";
import { todayInSP } from "../../lib/validation/_shared";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("isolamento da geração de ocorrências", () => {
  it("gerar em WS_A não cria nada em WS_B", async () => {
    // Regra em WS_A
    await withWorkspace(WS_A, async (db) => {
      const acc = await db.account.create({ data: { name: "A", type: "CHECKING" } });
      await db.recurringRule.create({
        data: { accountId: acc.id, type: "EXPENSE", name: "R", amountCents: 100, frequency: "MONTHLY", dayOfMonth: 10, startDate: new Date(todayInSP() + "T12:00:00-03:00") },
      });
    });

    await generateDueOccurrences(WS_A);

    const inB = await withWorkspace(WS_B, (db) => db.transaction.count());
    expect(inB).toBe(0);
    const inA = await withWorkspace(WS_A, (db) => db.transaction.count());
    expect(inA).toBeGreaterThan(0);
  });
});
