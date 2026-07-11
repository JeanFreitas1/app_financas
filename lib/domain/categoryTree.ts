import type { Category } from "@prisma/client";

export type CategoryNode = Category & { children: CategoryNode[] };

export function buildCategoryTree(categories: Category[]): CategoryNode[] {
  const byId = new Map<string, CategoryNode>(categories.map((c) => [c.id, { ...c, children: [] }]));
  const roots: CategoryNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export type CategoryRef = { id: string; parentId: string | null };

/** true se setar `newParentId` como pai de `id` criaria ciclo (self ou descendente virando pai). */
export function wouldCreateCycle(categories: CategoryRef[], id: string, newParentId: string): boolean {
  const parentById = new Map(categories.map((c) => [c.id, c.parentId]));
  let cursor: string | null | undefined = newParentId;
  while (cursor != null) {
    if (cursor === id) return true;
    cursor = parentById.get(cursor);
  }
  return false;
}
