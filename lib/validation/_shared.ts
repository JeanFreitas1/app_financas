import { z } from "zod";

export const cents = z.number().int().positive();

// "hoje" em America/Sao_Paulo, como YYYY-MM-DD
export function todayInSP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export const pastOrToday = z.string().refine((d) => d <= todayInSP(), { message: "Data não pode ser futura" });

// hoje + N anos (SP), como YYYY-MM-DD — teto de sanidade pra data futura
export function plusYearsSP(years: number): string {
  const [y, m, d] = todayInSP().split("-").map(Number);
  return `${y + years}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// aceita passado/hoje/futuro, mas barra typo (> hoje + 5 anos)
export const futureOkDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
  .refine((d) => d <= plusYearsSP(5), { message: "Data muito distante" });
