import { describe, it, expect, beforeEach } from "vitest";
import { seedTwoWorkspaces, WS_A } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";
import { todayInSP } from "../../lib/validation/_shared";
import { listRecurringRules } from "../../lib/data/recurring";

beforeEach(async () => {
  await seedTwoWorkspaces();
});

describe("listRecurringRules", () => {
  it("lista as regras do espaço com conta e categoria", async () => {
    await withWorkspace(WS_A, async (db) => {
      const acc = await db.account.create({ data: { name: "Conta", type: "CHECKING" } });
      await db.recurringRule.create({
        data: { accountId: acc.id, type: "EXPENSE", name: "Aluguel", amountCents: 120000, frequency: "MONTHLY", dayOfMonth: 10, startDate: new Date(todayInSP() + "T12:00:00-03:00") },
      });
    });
    const rules = await listRecurringRules(WS_A);
    expect(rules).toHaveLength(1);
    expect(rules[0].name).toBe("Aluguel");
    expect(rules[0].account.name).toBe("Conta");
  });
});
