import { z } from "zod";

export const createCategorySchema = z.object({
  name: z.string().min(1),
  type: z.enum(["EXPENSE", "INCOME"]),
  parentId: z.string().nullish(),
  icon: z.string().nullish(),
  color: z.string().nullish(),
});

export const updateCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  parentId: z.string().nullish(),
});

export const archiveCategorySchema = z.object({ id: z.string().min(1) });

export const deleteCategorySchema = z.object({ id: z.string().min(1) });
