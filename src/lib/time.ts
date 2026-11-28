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
