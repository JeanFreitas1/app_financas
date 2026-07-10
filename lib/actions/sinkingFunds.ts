"use server";
import { defineAction } from "./defineAction";
import {
  createSinkingFundSchema,
  updateSinkingFundSchema,
  sinkingFundAmountSchema,
  deleteSinkingFundSchema,
} from "../validation/sinkingFunds";
import { sumSinkingFundEntries } from "../domain/sinkingFund";

function spDate(ymd: string): Date {
  return new Date(ymd + "T12:00:00-03:00");
}

export const createSinkingFund = defineAction(createSinkingFundSchema, async (db, _ctx, input) => {
  const fund = await db.sinkingFund.create({
    data: {
      name: input.name,
      targetCents: input.targetCents,
      monthlyContributionCents: input.monthlyContributionCents,
      dueDate: input.dueDate ? spDate(input.dueDate) : null,
    },
  });
  if (input.initialCents != null && input.initialCents > 0) {
    await db.sinkingFundEntry.create({
      data: { fundId: fund.id, kind: "CONTRIBUTION", amountCents: input.initialCents, monthKey: null },
    });
  }
  return fund;
});

export const updateSinkingFund = defineAction(updateSinkingFundSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } }); // RLS escopa
  if (!f) throw new Error("Caixinha não encontrada");
  return db.sinkingFund.update({
    where: { id: input.id },
    data: {
      name: input.name ?? f.name,
      targetCents: input.targetCents ?? f.targetCents,
      monthlyContributionCents: input.monthlyContributionCents ?? f.monthlyContributionCents, // 0 pausa
      dueDate: input.dueDate === undefined ? f.dueDate : input.dueDate ? spDate(input.dueDate) : null,
    },
  });
});

export const deleteSinkingFund = defineAction(deleteSinkingFundSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } });
  if (!f) throw new Error("Caixinha não encontrada");
  await db.sinkingFund.delete({ where: { id: input.id } }); // entries somem via Cascade
  return { id: input.id };
});

export const contributeSinkingFund = defineAction(sinkingFundAmountSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } });
  if (!f) throw new Error("Caixinha não encontrada");
  // Aporte manual é livre — PODE ultrapassar a meta.
  return db.sinkingFundEntry.create({
    data: { fundId: f.id, kind: "CONTRIBUTION", amountCents: input.amountCents, monthKey: null },
  });
});

export const withdrawSinkingFund = defineAction(sinkingFundAmountSchema, async (db, _ctx, input) => {
  const f = await db.sinkingFund.findUnique({ where: { id: input.id } });
  if (!f) throw new Error("Caixinha não encontrada");
  const entries = await db.sinkingFundEntry.findMany({ where: { fundId: f.id } });
  if (input.amountCents > sumSinkingFundEntries(entries)) throw new Error("Saldo insuficiente na caixinha");
  return db.sinkingFundEntry.create({
    data: { fundId: f.id, kind: "WITHDRAWAL", amountCents: input.amountCents, monthKey: null },
  });
});
