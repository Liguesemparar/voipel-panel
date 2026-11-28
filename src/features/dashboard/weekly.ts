import { DateTime } from "luxon";
import type { Db } from "@/db/client";
import { sumMoney } from "@/lib/money";
import { monthWeeks, ZONE, type MonthWeek } from "@/lib/time";
import { dailyTotals } from "./daily-totals";

export type WeekPoint = {
  start: string;
  end: string;
  total: string;
  status: "complete" | "in_progress";
  /** Dias da semana já decorridos (1..7); 7 quando completa. */
  daysElapsed: number;
};

export type WeekRow = {
  index: number;
  current: WeekPoint | null;
  previous: WeekPoint | null;
  /** Só na semana em andamento: total do mês anterior nos MESMOS primeiros dias da semana. */
  previousSameDays?: string;
};

export type WeeklyComparison = { currentLabel: string; previousLabel: string; weeks: WeekRow[] };

const label = (m: DateTime) => {
  const s = m.setLocale("pt-BR").toFormat("LLLL 'de' yyyy");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/**
 * Comparativo semanal (mês atual × anterior). Semanas seg–dom, atribuídas ao mês pela quinta-feira,
 * então cada semana tem 7 dias completos e é comparável semana a semana (1ª com 1ª, 2ª com 2ª…).
 */
export async function weeklyComparison(db: Db, now: Date = new Date()): Promise<WeeklyComparison> {
  const nowSp = DateTime.fromJSDate(now, { zone: ZONE });
  const today = nowSp.toISODate()!;
  const curMonth = nowSp.startOf("month");
  const prevMonth = curMonth.minus({ months: 1 });
  const curWeeks = monthWeeks(curMonth.year, curMonth.month);
  const prevWeeks = monthWeeks(prevMonth.year, prevMonth.month);

  const from = DateTime.fromISO(prevWeeks[0].start, { zone: ZONE }).toUTC().toJSDate();
  const to = DateTime.fromISO(curWeeks.at(-1)!.end, { zone: ZONE }).plus({ days: 1 }).toUTC().toJSDate();
  const byDate = await dailyTotals(db, from, to);

  const days = (w: MonthWeek) => Array.from({ length: 7 }, (_, i) => DateTime.fromISO(w.start, { zone: "utc" }).plus({ days: i }).toISODate()!);
  const sum = (dates: string[]) => sumMoney(dates.map((d) => byDate.get(d) ?? "0"));

  const point = (w: MonthWeek): WeekPoint | null => {
    if (w.start > today) return null; // semana futura
    const inProgress = w.end >= today;
    const daysElapsed = inProgress ? days(w).filter((d) => d <= today).length : 7;
    return { start: w.start, end: w.end, total: sum(days(w)), status: inProgress ? "in_progress" : "complete", daysElapsed };
  };

  const rows: WeekRow[] = Array.from({ length: Math.max(curWeeks.length, prevWeeks.length) }, (_, i) => {
    const cw = curWeeks[i];
    const pw = prevWeeks[i];
    const current = cw ? point(cw) : null;
    const previous = pw ? point(pw) : null;
    const row: WeekRow = { index: i + 1, current, previous };
    if (current?.status === "in_progress" && pw && previous) {
      row.previousSameDays = sum(days(pw).slice(0, current.daysElapsed));
    }
    return row;
  });

  return { currentLabel: label(curMonth), previousLabel: label(prevMonth), weeks: rows };
}
