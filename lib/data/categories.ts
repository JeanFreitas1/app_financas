import "server-only";
import type { TxType } from "@prisma/client";
import { withWorkspace } from "../tenant";
import { buildCategoryTree, type CategoryNode } from "../domain/categoryTree";

export function listCategoryTree(workspaceId: string, type: TxType): Promise<CategoryNode[]> {
  return withWorkspace(workspaceId, async (db) =>
    buildCategoryTree(
      await db.category.findMany({ where: { type, archived: false }, orderBy: { name: "asc" } }),
    ),
  );
}
