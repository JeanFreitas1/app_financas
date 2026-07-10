import type { PrismaClient } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";
import { todayInSP } from "../validation/_shared";
import { planAutoContributions } from "../domain/sinkingFund";
import { sinkingFundsWithBalanceWith } from "../data/sinkingFunds";

/** "YYYY-MM" da data no fuso SP (createdAt é timestamp real, não meio-dia SP — precisa do Intl). */
function monthKeySP(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d).slice(0, 7);
}

/**
 * NÚCLEO: materializa as contribuições AUTO pendentes de todas as caixinhas do espaço.
 * Idempotente: @@unique([fundId, monthKey]) + createMany({ skipDuplicates }) —
 * dois loads concorrentes não duplicam mês. Recebe `db` JÁ escopado; não abre transação.
 */
export async function ensureSinkingFundContributionsWith(db: ScopedPrismaClient, workspaceId: string): Promise<void> {
  const funds = await sinkingFundsWithBalanceWith(db, workspaceId);
  if (funds.length === 0) return;
  // Último monthKey AUTO por caixinha (MAX lexicográfico funciona p/ "YYYY-MM").
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT e."fundId", MAX(e."monthKey") AS "lastAutoMonthKey"
    FROM "SinkingFundEntry" e
    WHERE e."workspaceId" = ${workspaceId} AND e.kind = 'AUTO'
    GROUP BY e."fundId"`) as Array<{ fundId: string; lastAutoMonthKey: string | null }>;
  const lastByFund = new Map(rows.map((r) => [r.fundId, r.lastAutoMonthKey]));
  const nowMonthKey = todayInSP().slice(0, 7);
  const data = funds.flatMap((f) =>
    planAutoContributions({
      createdAtMonthKey: monthKeySP(f.createdAt),
      lastAutoMonthKey: lastByFund.get(f.id) ?? null,
      nowMonthKey,
      monthlyCents: f.monthlyContributionCents,
      targetCents: f.targetCents,
      currentCents: f.currentCents,
    }).map((p) => ({ fundId: f.id, kind: "AUTO" as const, amountCents: p.amountCents, monthKey: p.monthKey })),
  );
  if (data.length) await db.sinkingFundEntry.createMany({ data, skipDuplicates: true });
}

/** WRAPPER RSC: abre o próprio withWorkspace (precedente = generateDueOccurrences). NUNCA de dentro de action. */
export async function ensureSinkingFundContributions(workspaceId: string): Promise<void> {
  await withWorkspace(workspaceId, (db) => ensureSinkingFundContributionsWith(db, workspaceId));
}
