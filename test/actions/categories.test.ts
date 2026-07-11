import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant — withWorkspace roda de verdade contra o DB

import {
  createCategory,
  updateCategory,
  archiveCategory,
  deleteCategory,
} from "../../lib/actions/categories";
import { createAccount } from "../../lib/actions/accounts";
import { listCategoryTree } from "../../lib/data/categories";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  USER_A = s.USER_A;
});

describe("actions de categorias", () => {
  it("cria pai + filha e listCategoryTree aninha a filha sob o pai", async () => {
    // Create parent
    const parentResult = await createCategory({
      name: "Alimentação",
      type: "EXPENSE",
    });
    expect(parentResult.ok).toBe(true);
    if (!parentResult.ok) throw new Error("Expected ok");
    const parent = parentResult.data;

    // Create child with parentId
    const childResult = await createCategory({
      name: "Restaurantes",
      type: "EXPENSE",
      parentId: parent.id,
    });
    expect(childResult.ok).toBe(true);
    if (!childResult.ok) throw new Error("Expected ok");
    const child = childResult.data;

    // listCategoryTree should return parent with child nested
    const tree = await listCategoryTree(WS_A, "EXPENSE");
    expect(tree).toHaveLength(1); // only the parent at root
    const rootNode = tree[0];
    expect(rootNode.id).toBe(parent.id);
    expect(rootNode.name).toBe("Alimentação");
    expect(rootNode.children).toHaveLength(1);
    expect(rootNode.children[0].id).toBe(child.id);
    expect(rootNode.children[0].name).toBe("Restaurantes");
  });

  it("archiveCategory esconde do tree mas mantém a linha no DB com archived:true", async () => {
    const created = await createCategory({ name: "Lazer", type: "EXPENSE" });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("Expected ok");
    const cat = created.data;

    // Archive it
    const archived = await archiveCategory({ id: cat.id });
    expect(archived.ok).toBe(true);

    // Should not appear in listCategoryTree (filters archived: false)
    const tree = await listCategoryTree(WS_A, "EXPENSE");
    expect(tree.find((n) => n.id === cat.id)).toBeUndefined();

    // But row still exists in DB with archived: true (use withWorkspace for RLS-scoped read)
    const row = await withWorkspace(WS_A, (db) => db.category.findUnique({ where: { id: cat.id } }));
    expect(row).not.toBeNull();
    expect(row?.archived).toBe(true);
  });

  it("deleteCategory → transação fica com categoryId = null (ON DELETE SET NULL)", async () => {
    // Create an account via action (goes through withWorkspace + RLS)
    const accountResult = await createAccount({ name: "Conta Teste", type: "CHECKING" });
    expect(accountResult.ok).toBe(true);
    if (!accountResult.ok) throw new Error("Expected ok");
    const account = accountResult.data;

    // Create category via action
    const catResult = await createCategory({ name: "Saúde", type: "EXPENSE" });
    expect(catResult.ok).toBe(true);
    if (!catResult.ok) throw new Error("Expected ok");
    const cat = catResult.data;

    // Create a transaction referencing this category via withWorkspace (RLS-scoped)
    const tx = await withWorkspace(WS_A, (db) =>
      db.transaction.create({
        data: {
          accountId: account.id,
          categoryId: cat.id,
          type: "EXPENSE",
          amountCents: 100,
          date: new Date(),
        },
      }),
    );
    expect(tx.categoryId).toBe(cat.id);

    // Delete the category
    const deleted = await deleteCategory({ id: cat.id });
    expect(deleted.ok).toBe(true);

    // Transaction's categoryId should now be null (ON DELETE SET NULL)
    const txAfter = await withWorkspace(WS_A, (db) =>
      db.transaction.findUnique({ where: { id: tx.id } }),
    );
    expect(txAfter).not.toBeNull();
    expect(txAfter?.categoryId).toBeNull();
  });

  it("promove subcategoria a raiz com parentId: null", async () => {
    const parent = await createCategory({ name: "Casa", type: "EXPENSE" });
    if (!parent.ok) throw new Error("Expected ok");
    const child = await createCategory({ name: "Luz", type: "EXPENSE", parentId: parent.data.id });
    if (!child.ok) throw new Error("Expected ok");

    const res = await updateCategory({ id: child.data.id, parentId: null });
    expect(res.ok).toBe(true);

    const row = await withWorkspace(WS_A, (db) => db.category.findUnique({ where: { id: child.data.id } }));
    expect(row?.parentId).toBeNull();
  });

  it("parentId ausente (undefined) mantém o pai atual", async () => {
    const parent = await createCategory({ name: "Casa2", type: "EXPENSE" });
    if (!parent.ok) throw new Error("Expected ok");
    const child = await createCategory({ name: "Água", type: "EXPENSE", parentId: parent.data.id });
    if (!child.ok) throw new Error("Expected ok");

    const res = await updateCategory({ id: child.data.id, name: "Água e esgoto" });
    expect(res.ok).toBe(true);

    const row = await withWorkspace(WS_A, (db) => db.category.findUnique({ where: { id: child.data.id } }));
    expect(row?.parentId).toBe(parent.data.id);
  });

  it("rejeita pai de type divergente no create e no update", async () => {
    const income = await createCategory({ name: "Salário X", type: "INCOME" });
    if (!income.ok) throw new Error("Expected ok");

    const created = await createCategory({ name: "Mercado", type: "EXPENSE", parentId: income.data.id });
    expect(created.ok).toBe(false);
    if (created.ok) throw new Error("Expected fail");
    expect(created.error.message).toBe("Pai deve ser do mesmo tipo");

    const expense = await createCategory({ name: "Mercado", type: "EXPENSE" });
    if (!expense.ok) throw new Error("Expected ok");
    const updated = await updateCategory({ id: expense.data.id, parentId: income.data.id });
    expect(updated.ok).toBe(false);
    if (updated.ok) throw new Error("Expected fail");
    expect(updated.error.message).toBe("Pai deve ser do mesmo tipo");
  });

  it("rejeita ciclo: self-parent e reparent para descendente", async () => {
    const a = await createCategory({ name: "A", type: "EXPENSE" });
    if (!a.ok) throw new Error("Expected ok");
    const b = await createCategory({ name: "B", type: "EXPENSE", parentId: a.data.id });
    if (!b.ok) throw new Error("Expected ok");

    const self = await updateCategory({ id: a.data.id, parentId: a.data.id });
    expect(self.ok).toBe(false);
    if (self.ok) throw new Error("Expected fail");
    expect(self.error.message).toBe("Categoria não pode ser pai dela mesma ou de um ancestral");

    const cycle = await updateCategory({ id: a.data.id, parentId: b.data.id });
    expect(cycle.ok).toBe(false);
    if (cycle.ok) throw new Error("Expected fail");
    expect(cycle.error.message).toBe("Categoria não pode ser pai dela mesma ou de um ancestral");
  });
});
