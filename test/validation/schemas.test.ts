import { describe, it, expect } from "vitest";
import { createTransactionSchema } from "../../lib/validation/transactions";
import { createAccountSchema } from "../../lib/validation/accounts";

describe("validação", () => {
  it("rejeita amountCents <= 0", () => {
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 0, date: "2026-06-19" }).success).toBe(false);
  });
  it("rejeita data muito distante (> hoje + 5 anos)", () => {
    // futureOkDate aceita futuro próximo (vira PENDING); só barra typo distante
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2999-01-01" }).success).toBe(false);
  });
  it("aceita conta CHECKING válida", () => {
    expect(createAccountSchema.safeParse({ name: "Nubank", type: "CHECKING", openingBalanceCents: 0 }).success).toBe(true);
  });
  it("aceita CREDIT_CARD com closingDay e dueDay válidos", () => {
    expect(
      createAccountSchema.safeParse({ name: "Nubank", type: "CREDIT_CARD", creditLimitCents: 500000, closingDay: 20, dueDay: 5 }).success,
    ).toBe(true);
  });
  it("rejeita CREDIT_CARD sem closingDay/dueDay", () => {
    expect(createAccountSchema.safeParse({ name: "C", type: "CREDIT_CARD" }).success).toBe(false);
  });
  it("rejeita closingDay fora de 1-31", () => {
    expect(createAccountSchema.safeParse({ name: "C", type: "CREDIT_CARD", closingDay: 40, dueDay: 5 }).success).toBe(false);
  });
  it("aceita installments 1-36 e rejeita fora", () => {
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2026-06-19", installments: 12 }).success).toBe(true);
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2026-06-19", installments: 0 }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ accountId: "a", type: "EXPENSE", amountCents: 100, date: "2026-06-19", installments: 37 }).success).toBe(false);
  });
});
