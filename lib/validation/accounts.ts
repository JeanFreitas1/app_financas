import { z } from "zod";

export const createAccountSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["CHECKING", "SAVINGS", "CASH"]), // CREDIT_CARD só na Fase 3
  openingBalanceCents: z.number().int().default(0),
});

export const updateAccountSchema = z.object({ id: z.string().min(1), name: z.string().min(1).optional() });

export const archiveAccountSchema = z.object({ id: z.string().min(1) });
