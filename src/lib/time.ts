import { DateTime } from "luxon";

export const ZONE = "America/Sao_Paulo";

/** Período de faturamento; `endsAt` é exclusivo. */
export type Period = { startsAt: Date; endsAt: Date; lastDay: string };

export function periodStartingIn(year: number, month: number, startDay: number): Period {
  const start = DateTime.fromObject({ year, month, day: startDay }, { zone: ZONE });
  const end = start.plus({ months: 1 });
  return {
    startsAt: start.toUTC().toJSDate(),
    endsAt: end.toUTC().toJSDate(),
    lastDay: end.minus({ days: 1 }).toISODate()!,
  };
}

export function dueDate(period: Period, offsetDays: number): string {
  return DateTime.fromISO(period.lastDay, { zone: ZONE }).plus({ days: offsetDays }).toISODate()!;
}

export function formatSaoPaulo(d: Date | string): string {
  const dt = typeof d === "string" ? DateTime.fromISO(d, { zone: "utc" }) : DateTime.fromJSDate(d);
  return dt.setZone(ZONE).toFormat("dd/MM/yyyy HH:mm:ss");
}

const API_FORMAT = "yyyy-MM-dd HH:mm:ss";

export function toApiUtc(d: Date): string {
  return DateTime.fromJSDate(d, { zone: "utc" }).toFormat(API_FORMAT);
}

export function fromApiUtc(s: string): Date {
  return DateTime.fromFormat(s, API_FORMAT, { zone: "utc" }).toJSDate();
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** 00:00 (BRT) do dia 1º do mês anterior ao de `now`, como instante UTC. Início do histórico que o dashboard precisa. */
export function previousMonthStart(now: Date): Date {
  return DateTime.fromJSDate(now, { zone: ZONE }).startOf("month").minus({ months: 1 }).toUTC().toJSDate();
}

/**
 * Início do histórico necessário ao dashboard: a segunda-feira (00:00 BRT) da semana que contém o dia 1º do
 * mês anterior — assim as semanas do mês anterior (atribuídas pela quinta-feira) vêm completas.
 */
export function historyStart(now: Date): Date {
  return DateTime.fromJSDate(previousMonthStart(now), { zone: ZONE }).startOf("week").toUTC().toJSDate();
}

export type MonthWeek = { index: number; start: string; end: string };

/**
 * Semanas (segunda a domingo) de um mês. Cada semana pertence ao mês que contém a sua QUINTA-FEIRA,
 * então todas têm 7 dias completos (podem invadir o mês vizinho) e o mês tem 4 ou 5 semanas.
 * Datas em 'YYYY-MM-DD' (calendário, sem fuso).
 */
export function monthWeeks(year: number, month: number): MonthWeek[] {
  let thursday = DateTime.fromObject({ year, month, day: 1 }, { zone: "utc" });
  while (thursday.weekday !== 4) thursday = thursday.plus({ days: 1 });
  const weeks: MonthWeek[] = [];
  while (thursday.month === month) {
    const monday = thursday.minus({ days: 3 });
    weeks.push({ index: weeks.length + 1, start: monday.toISODate()!, end: monday.plus({ days: 6 }).toISODate()! });
    thursday = thursday.plus({ days: 7 });
  }
  return weeks;
}
