import { describe, it, expect } from "vitest";
import { createRecurringRuleSchema, confirmPendingSchema } from "../../lib/validation/recurring";

const base = {
  name: "Aluguel", accountId: "acc1", type: "EXPENSE", amountCents: 120000,
  kind: "FIXA_CONFIRMO", frequency: "MONTHLY", dayOfMonth: 10, startDate: "2026-06-10",
};

describe("createRecurringRuleSchema", () => {
  it("aceita uma regra MONTHLY válida", () => {
    expect(createRecurringRuleSchema.safeParse(base).success).toBe(true);
  });
  it("exige dayOfMonth em MONTHLY", () => {
    const r = createRecurringRuleSchema.safeParse({ ...base, dayOfMonth: undefined });
    expect(r.success).toBe(false);
  });
  it("WEEKLY não exige dayOfMonth", () => {
    const r = createRecurringRuleSchema.safeParse({ ...base, frequency: "WEEKLY", dayOfMonth: undefined });
    expect(r.success).toBe(true);
  });
  it("rejeita kind inválido e amount não-positivo", () => {
    expect(createRecurringRuleSchema.safeParse({ ...base, kind: "X" }).success).toBe(false);
    expect(createRecurringRuleSchema.safeParse({ ...base, amountCents: 0 }).success).toBe(false);
  });
});

describe("confirmPendingSchema", () => {
  it("aceita só id, ou id + finalAmountCents positivo", () => {
    expect(confirmPendingSchema.safeParse({ id: "t1" }).success).toBe(true);
    expect(confirmPendingSchema.safeParse({ id: "t1", finalAmountCents: 5000 }).success).toBe(true);
    expect(confirmPendingSchema.safeParse({ id: "t1", finalAmountCents: 0 }).success).toBe(false);
  });
});
