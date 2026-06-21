import "server-only";
import type { TxStatus } from "@prisma/client";
import { withWorkspace } from "../tenant";

export type TxFilters = { accountId?: string; categoryId?: string; from?: string; to?: string; status?: TxStatus };

export function listTransactions(workspaceId: string, f: TxFilters = {}) {
  return withWorkspace(workspaceId, (db) =>
    db.transaction.findMany({
      where: {
        accountId: f.accountId,
        categoryId: f.categoryId,
        status: f.status,
        date:
          f.from || f.to
            ? {
                gte: f.from ? new Date(f.from + "T00:00:00-03:00") : undefined,
                lte: f.to ? new Date(f.to + "T23:59:59-03:00") : undefined,
              }
            : undefined,
      },
      include: { account: true, category: true, createdBy: true },
      orderBy: { date: "desc" },
    }),
  );
}
