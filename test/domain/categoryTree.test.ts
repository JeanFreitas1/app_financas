import { describe, it, expect } from "vitest";
import { buildCategoryTree } from "../../lib/domain/categoryTree";

const c = (id: string, parentId: string | null) => ({ id, parentId, name: id, type: "EXPENSE" } as any);

describe("buildCategoryTree", () => {
  it("aninha filhas sob o pai e mantém raízes", () => {
    const tree = buildCategoryTree([c("a", null), c("a1", "a"), c("b", null)]);
    expect(tree.map((n) => n.id)).toEqual(["a", "b"]);
    expect(tree[0].children.map((n) => n.id)).toEqual(["a1"]);
  });
  it("filha órfã (pai ausente) vira raiz", () => {
    const tree = buildCategoryTree([c("x1", "ghost")]);
    expect(tree.map((n) => n.id)).toEqual(["x1"]);
  });
});
