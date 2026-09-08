import { z } from "zod";
import { todayInSP } from "../date";

export const cents = z.number().int().positive();

export const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");

export const pastOrToday = z.string().refine((d) => d <= todayInSP(), { message: "Data não pode ser futura" });

// hoje + N anos (SP), como YYYY-MM-DD — teto de sanidade pra data futura
function plusYearsSP(years: number): string {
  const [y, m, d] = todayInSP().split("-").map(Number);
  return `${y + years}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// aceita passado/hoje/futuro, mas barra typo (> hoje + 5 anos)
export const futureOkDate = ymd.refine((d) => d <= plusYearsSP(5), { message: "Data muito distante" });
