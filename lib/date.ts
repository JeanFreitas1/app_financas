// lib/date.ts — o app inteiro pensa em America/Sao_Paulo. Todo formatador de data vive aqui.
const TZ = "America/Sao_Paulo";

const ISO_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }); // "YYYY-MM-DD"
const DIA_MES = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "short" }); // "08 de set."
const DIA_MES_NUM = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" }); // "08/09"
const DATA = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ }); // "08/09/2026"
const DIA_SEMANA = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "short" }); // "seg., 08 de set."

/** Data (instante real) como "YYYY-MM-DD" no fuso SP. */
type DateLike = Date | string;
const asDate = (d: DateLike) => (d instanceof Date ? d : new Date(d));

export function isoDaySP(d: DateLike): string {
  return ISO_DIA.format(asDate(d));
}

/** "Hoje" em SP como "YYYY-MM-DD". */
export function todayInSP(): string {
  return isoDaySP(new Date());
}

/** "YYYY-MM" no fuso SP. */
export function monthKeySP(d: DateLike): string {
  return isoDaySP(d).slice(0, 7);
}

/** "YYYY-MM-DD" → Date ao meio-dia de SP (evita pular de dia por fuso). */
export function dateAtNoonSP(ymd: string): Date {
  return new Date(ymd + "T12:00:00-03:00");
}

export const formatDiaMes = (d: DateLike) => DIA_MES.format(asDate(d));
export const formatDiaMesNum = (d: DateLike) => DIA_MES_NUM.format(asDate(d));
export const formatData = (d: DateLike) => DATA.format(asDate(d));
export const formatDiaSemana = (d: DateLike) => DIA_SEMANA.format(asDate(d));
