import "server-only";
import type { PrismaClient, SinkingFund, SinkingFundEntry } from "@prisma/client";
import { withWorkspace, type ScopedPrismaClient } from "../tenant";

export type SinkingFundWithBalance = SinkingFund & { currentCents: number };

// NÚCLEO: recebe o `db` JÁ escopado. Saldo = signed-SUM do ledger (fonte de verdade).
export async function sinkingFundsWithBalanceWith(
  db: ScopedPrismaClient,
  workspaceId: string,
): Promise<SinkingFundWithBalance[]> {
  const funds = await db.sinkingFund.findMany({ orderBy: { createdAt: "asc" } });
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT f.id AS "fundId",
           COALESCE(SUM(CASE WHEN e.kind = 'WITHDRAWAL' THEN -e."amountCents" ELSE e."amountCents" END), 0)::int AS "currentCents"
    FROM "SinkingFund" f
    LEFT JOIN "SinkingFundEntry" e ON e."fundId" = f.id AND e."workspaceId" = f."workspaceId"
    WHERE f."workspaceId" = ${workspaceId}
    GROUP BY f.id`) as Array<{ fundId: string; currentCents: number }>;
  const map = new Map(rows.map((r) => [r.fundId, Number(r.currentCents)]));
  return funds.map((f) => ({ ...f, currentCents: map.get(f.id) ?? 0 }));
}

// WRAPPER RSC (abre o próprio withWorkspace). NUNCA chamar de dentro de uma action.
export async function getSinkingFunds(workspaceId: string): Promise<SinkingFundWithBalance[]> {
  return withWorkspace(workspaceId, (db) => sinkingFundsWithBalanceWith(db, workspaceId));
}

// NÚCLEO: Σ saldo(f) do espaço — consumido pelo cálculo do disponível.
export async function reservedCentsWith(db: ScopedPrismaClient, workspaceId: string): Promise<number> {
  const rows = (await (db as unknown as PrismaClient).$queryRaw`
    SELECT COALESCE(SUM(CASE WHEN e.kind = 'WITHDRAWAL' THEN -e."amountCents" ELSE e."amountCents" END), 0)::int AS "reservedCents"
    FROM "SinkingFundEntry" e
    WHERE e."workspaceId" = ${workspaceId}`) as Array<{ reservedCents: number }>;
  return Number(rows[0]?.reservedCents ?? 0);
}

// WRAPPER RSC: extrato de uma caixinha (client escopado — RLS filtra o tenant; fundId filtra o fund).
export async function getSinkingFundEntries(workspaceId: string, fundId: string): Promise<SinkingFundEntry[]> {
  return withWorkspace(workspaceId, (db) =>
    db.sinkingFundEntry.findMany({ where: { fundId }, orderBy: { createdAt: "desc" } }),
  );
}

// WRAPPER RSC: extratos de TODAS as caixinhas em 1 transação (evita N+1 no load da página).
export async function getSinkingFundEntriesByFund(
  workspaceId: string,
): Promise<Record<string, SinkingFundEntry[]>> {
  const entries = await withWorkspace(workspaceId, (db) =>
    db.sinkingFundEntry.findMany({ orderBy: { createdAt: "desc" } }),
  );
  const byFund: Record<string, SinkingFundEntry[]> = {};
  for (const e of entries) (byFund[e.fundId] ??= []).push(e);
  return byFund;
}
