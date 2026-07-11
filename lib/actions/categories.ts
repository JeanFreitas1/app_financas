"use server";
import { defineAction } from "./defineAction";
import { wouldCreateCycle } from "../domain/categoryTree";
import {
  createCategorySchema,
  updateCategorySchema,
  archiveCategorySchema,
  deleteCategorySchema,
} from "../validation/categories";

export const createCategory = defineAction(createCategorySchema, async (db, _ctx, input) => {
  if (input.parentId) {
    const p = await db.category.findUnique({ where: { id: input.parentId } });
    if (!p) throw new Error("Categoria pai inválida");
    if (p.type !== input.type) throw new Error("Pai deve ser do mesmo tipo");
  }
  return db.category.create({
    data: {
      name: input.name,
      type: input.type,
      parentId: input.parentId ?? null,
      icon: input.icon ?? null,
      color: input.color ?? null,
    },
  });
});

export const updateCategory = defineAction(updateCategorySchema, async (db, _ctx, input) => {
  const c = await db.category.findUnique({ where: { id: input.id } });
  if (!c) throw new Error("Categoria não encontrada");
  if (input.parentId != null) {
    const p = await db.category.findUnique({ where: { id: input.parentId } });
    if (!p) throw new Error("Categoria pai inválida");
    if (p.type !== c.type) throw new Error("Pai deve ser do mesmo tipo");
    const all = await db.category.findMany({ select: { id: true, parentId: true } });
    if (wouldCreateCycle(all, input.id, input.parentId)) {
      throw new Error("Categoria não pode ser pai dela mesma ou de um ancestral");
    }
  }
  return db.category.update({
    where: { id: input.id },
    data: {
      name: input.name ?? c.name,
      // padrão Fase 2: undefined = "não mexer"; null = promover a raiz
      parentId: input.parentId === undefined ? c.parentId : input.parentId,
    },
  });
});

export const archiveCategory = defineAction(
  archiveCategorySchema,
  async (db, _ctx, input) =>
    db.category.update({ where: { id: input.id }, data: { archived: true } }),
);

export const deleteCategory = defineAction(
  deleteCategorySchema,
  async (db, _ctx, input) => db.category.delete({ where: { id: input.id } }),
); // SetNull nas transações via FK onDelete
