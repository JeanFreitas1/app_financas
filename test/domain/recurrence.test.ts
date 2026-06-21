import { describe, it, expect } from "vitest";
import {
  noonSP, lastDayOfMonth, addDays, addMonths, occurrenceDates,
} from "../../lib/domain/recurrence";

const iso = (d: Date) => d.toISOString();

describe("helpers de data", () => {
  it("noonSP produz meio-dia SP (15:00Z) e getUTC* = data SP", () => {
    const d = noonSP(2026, 6, 10);
    expect(iso(d)).toBe("2026-06-10T15:00:00.000Z");
    expect(d.getUTCFullYear()).toBe(2026);
    expect(d.getUTCMonth()).toBe(5); // junho (0-based)
    expect(d.getUTCDate()).toBe(10);
  });

  it("lastDayOfMonth: fev 2026 = 28, fev 2024 = 29, abr = 30", () => {
    expect(lastDayOfMonth(2026, 2)).toBe(28);
    expect(lastDayOfMonth(2024, 2)).toBe(29);
    expect(lastDayOfMonth(2026, 4)).toBe(30);
  });

  it("addDays soma 7 dias mantendo meio-dia SP", () => {
    expect(iso(addDays(noonSP(2026, 1, 30), 7))).toBe("2026-02-06T15:00:00.000Z");
  });

  it("addMonths faz clamp pro último dia do mês destino", () => {
    expect(iso(addMonths(noonSP(2026, 1, 31), 1))).toBe("2026-02-28T15:00:00.000Z");
    expect(iso(addMonths(noonSP(2026, 1, 15), 12))).toBe("2027-01-15T15:00:00.000Z");
  });
});

describe("occurrenceDates", () => {
  const from = noonSP(2026, 6, 1);
  const to = noonSP(2026, 12, 31);

  it("MONTHLY dia 10 → uma por mês na janela", () => {
    const r = { frequency: "MONTHLY" as const, dayOfMonth: 10, startDate: noonSP(2026, 1, 10), endDate: null };
    const days = occurrenceDates(r, from, to).map((d) => d.getUTCDate() + "/" + (d.getUTCMonth() + 1));
    expect(days).toEqual(["10/6", "10/7", "10/8", "10/9", "10/10", "10/11", "10/12"]);
  });

  it("MONTHLY dia 31 → clamp pro último dia em meses curtos", () => {
    const r = { frequency: "MONTHLY" as const, dayOfMonth: 31, startDate: noonSP(2026, 1, 31), endDate: null };
    const got = occurrenceDates(r, noonSP(2026, 2, 1), noonSP(2026, 4, 30)).map((d) => iso(d).slice(0, 10));
    expect(got).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("WEEKLY → a cada 7 dias a partir do startDate", () => {
    const r = { frequency: "WEEKLY" as const, dayOfMonth: null, startDate: noonSP(2026, 6, 1), endDate: null };
    const got = occurrenceDates(r, noonSP(2026, 6, 1), noonSP(2026, 6, 30)).map((d) => d.getUTCDate());
    expect(got).toEqual([1, 8, 15, 22, 29]);
  });

  it("YEARLY → mesmo dia/mês do startDate todo ano", () => {
    const r = { frequency: "YEARLY" as const, dayOfMonth: null, startDate: noonSP(2026, 3, 5), endDate: null };
    const got = occurrenceDates(r, noonSP(2026, 1, 1), noonSP(2028, 12, 31)).map((d) => iso(d).slice(0, 10));
    expect(got).toEqual(["2026-03-05", "2027-03-05", "2028-03-05"]);
  });

  it("respeita endDate e não gera antes do startDate", () => {
    const r = { frequency: "MONTHLY" as const, dayOfMonth: 10, startDate: noonSP(2026, 7, 10), endDate: noonSP(2026, 9, 10) };
    const got = occurrenceDates(r, noonSP(2026, 1, 1), noonSP(2026, 12, 31)).map((d) => iso(d).slice(0, 10));
    expect(got).toEqual(["2026-07-10", "2026-08-10", "2026-09-10"]);
  });
});
