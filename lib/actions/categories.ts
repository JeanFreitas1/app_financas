"use server";
import { defineAction } from "./defineAction";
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
  return db.category.update({
    where: { id: input.id },
    data: { name: input.name ?? c.name, parentId: input.parentId ?? c.parentId },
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
