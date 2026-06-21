import type { TxStatus } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { occurrenceDates, addMonths, noonSP } from "../domain/recurrence";
import { todayInSP } from "../validation/_shared";

function todaySPNoon(): Date {
  const [y, m, d] = todayInSP().split("-").map(Number);
  return noonSP(y, m, d);
}

/** NÚCLEO: recebe o `db` JÁ escopado (tx de withWorkspace OU db de uma action). Não abre transação. */
export async function generateDueOccurrencesWith(
  db: ScopedPrismaClient,
  _workspaceId: string,
  horizonMonths = 12,
): Promise<void> {
  const today = todaySPNoon();
  const horizon = addMonths(today, horizonMonths);
  const rules = await db.recurringRule.findMany();

  for (const r of rules) {
    const from = r.startDate > today ? r.startDate : today;
    const dates = occurrenceDates(
      { frequency: r.frequency, dayOfMonth: r.dayOfMonth, startDate: r.startDate, endDate: r.endDate },
      from,
      horizon,
    );
    if (dates.length === 0) continue;
    const data = dates.map((d) => ({
      accountId: r.accountId,
      categoryId: r.categoryId,
      type: r.type,
      amountCents: r.amountCents,
      date: d,
      description: r.name,
      recurringRuleId: r.id,
      status: (r.autoPost && d.getTime() <= today.getTime() ? "CLEARED" : "PENDING") as TxStatus,
    }));
    await db.transaction.createMany({ data, skipDuplicates: true });
  }

  // Maturação: ocorrências autoPost que já eram PENDING e venceram → CLEARED.
  const autoIds = rules.filter((r) => r.autoPost).map((r) => r.id);
  if (autoIds.length) {
    await db.transaction.updateMany({
      where: { recurringRuleId: { in: autoIds }, status: "PENDING", date: { lte: today } },
      data: { status: "CLEARED" },
    });
  }
}

/** WRAPPER RSC: abre o próprio withWorkspace (único write fora de defineAction; precedente = seed). */
export async function generateDueOccurrences(workspaceId: string, horizonMonths = 12): Promise<void> {
  await withWorkspace(workspaceId, (db) => generateDueOccurrencesWith(db, workspaceId, horizonMonths));
}
