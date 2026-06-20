import { z } from "zod";

export const cents = z.number().int().positive();

// "hoje" em America/Sao_Paulo, como YYYY-MM-DD
export function todayInSP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export const pastOrToday = z.string().refine((d) => d <= todayInSP(), { message: "Data não pode ser futura" });
