import "server-only";
import { withWorkspace } from "../tenant";

export function listRecurringRules(workspaceId: string) {
  return withWorkspace(workspaceId, (db) =>
    db.recurringRule.findMany({
      include: { account: true, category: true },
      orderBy: { name: "asc" },
    }),
  );
}
