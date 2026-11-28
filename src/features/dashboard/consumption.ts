import { DateTime } from "luxon";
import type { Db } from "@/db/client";
import { sumMoney } from "@/lib/money";
import { ZONE } from "@/lib/time";
import { dailyTotals } from "./daily-totals";

export type DayPoint = { day: number; amount: string };
/** Ponto do mês atual: inclui a média móvel dos 7 dias terminados nele (atravessa a virada de mês). */
export type CurrentPoint = DayPoint & { avg7: string };

export type BusinessDayStats = { total: string; days: number; average: string };

export type DailyConsumption = {
  current: { label: string; points: CurrentPoint[]; total: string };
  previous: { label: string; points: DayPoint[]; total: string; samePeriodTotal: string };
  /** Último dia (hoje) incluído na série do mês atual. */
  throughDay: number;
  /**
   * Média por dia útil (seg–sex) no mesmo período (dias 1..hoje) dos dois meses. Normaliza meses com
   * quantidades diferentes de segundas, sextas e fins de semana.
   */
  businessDays: {
    current: BusinessDayStats;
    previous: BusinessDayStats;
    /** (média atual − média anterior) / média anterior × 100; null se a média anterior foi zero. */
    variationPct: number | null;
  };
};

const label = (m: DateTime) => m.setLocale("pt-BR").toFormat("LLLL 'de' yyyy");
const isBusinessDay = (d: DateTime) => d.weekday <= 5;

/**
 * Consumo diário (R$) de todos os clientes: soma das chamadas efetuadas dos locais vinculados,
 * por dia em America/Sao_Paulo. Ajustes, créditos, recebidas e pernas internas não entram.
 */
export async function dailyConsumption(db: Db, now: Date = new Date()): Promise<DailyConsumption> {
  const nowSp = DateTime.fromJSDate(now, { zone: ZONE });
  const curStart = nowSp.startOf("month");
  const prevStart = curStart.minus({ months: 1 });
  const nextStart = curStart.plus({ months: 1 });
  const byDate = await dailyTotals(db, prevStart.toUTC().toJSDate(), nextStart.toUTC().toJSDate());

  const throughDay = nowSp.day;
  const amountOn = (start: DateTime, day: number) => sumMoney([byDate.get(start.set({ day }).toFormat("yyyy-MM-dd")) ?? "0"]);
  const days = (start: DateTime, n: number): DayPoint[] => Array.from({ length: n }, (_, i) => ({ day: i + 1, amount: amountOn(start, i + 1) }));

  const prevPoints = days(prevStart, prevStart.daysInMonth!);
  const curBase = days(curStart, throughDay);

  // Média móvel de 7 dias sobre a linha do tempo contínua (mês anterior + mês atual).
  const timeline = [...prevPoints, ...curBase].map((p) => Number(p.amount));
  const curPoints: CurrentPoint[] = curBase.map((p, i) => {
    const end = prevPoints.length + i;
    const window = timeline.slice(end - 6, end + 1);
    return { ...p, avg7: sumMoney([String(window.reduce((a, b) => a + b, 0) / 7)]) };
  });

  const stats = (start: DateTime, points: DayPoint[]): BusinessDayStats => {
    const biz = points.filter((p) => p.day <= throughDay && isBusinessDay(start.set({ day: p.day })));
    const total = sumMoney(biz.map((p) => p.amount));
    return { total, days: biz.length, average: biz.length ? sumMoney([String(Number(total) / biz.length)]) : "0.000000" };
  };
  const curStats = stats(curStart, curBase);
  const prevStats = stats(prevStart, prevPoints);
  const prevAvg = Number(prevStats.average);

  return {
    current: { label: label(curStart), points: curPoints, total: sumMoney(curBase.map((p) => p.amount)) },
    previous: {
      label: label(prevStart),
      points: prevPoints,
      total: sumMoney(prevPoints.map((p) => p.amount)),
      samePeriodTotal: sumMoney(prevPoints.filter((p) => p.day <= throughDay).map((p) => p.amount)),
    },
    throughDay,
    businessDays: {
      current: curStats,
      previous: prevStats,
      variationPct: prevAvg > 0 ? ((Number(curStats.average) - prevAvg) / prevAvg) * 100 : null,
    },
  };
}
