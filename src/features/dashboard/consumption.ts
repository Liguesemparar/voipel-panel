import { and, gte, inArray, lt, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import type { Db } from "@/db/client";
import { accessLocations, xdrs } from "@/db/schema";
import { sumMoney } from "@/lib/money";
import { ZONE } from "@/lib/time";

export type DayPoint = { day: number; amount: string };

export type MonthSeries = { label: string; points: DayPoint[]; total: string };

export type DailyConsumption = {
  current: MonthSeries;
  previous: MonthSeries & { samePeriodTotal: string };
  /** Último dia (de hoje) incluído na série do mês atual. */
  throughDay: number;
  /** (atual − anterior no mesmo período) / anterior no mesmo período × 100; null se o anterior foi zero. */
  variationPct: number | null;
};

const label = (m: DateTime) => m.setLocale("pt-BR").toFormat("LLLL 'de' yyyy");

/**
 * Consumo diário (R$) de todos os clientes: soma das chamadas efetuadas dos locais vinculados,
 * por dia em America/Sao_Paulo. Ajustes, créditos, recebidas e pernas internas não entram.
 */
export async function dailyConsumption(db: Db, now: Date = new Date()): Promise<DailyConsumption> {
  const nowSp = DateTime.fromJSDate(now, { zone: ZONE });
  const curStart = nowSp.startOf("month");
  const prevStart = curStart.minus({ months: 1 });
  const nextStart = curStart.plus({ months: 1 });

  // ZONE é uma constante do código (não vem de entrada de usuário): literal para o GROUP BY casar com o SELECT.
const day = sql<string>`to_char(${xdrs.connectTime} at time zone ${sql.raw(`'${ZONE}'`)}, 'YYYY-MM-DD')`;
  const rows = await db
    .select({ d: day, total: sql<string>`sum(${xdrs.chargedAmount})::text` })
    .from(xdrs)
    .where(
      and(
        sql`${xdrs.kind} = 'call_out'`,
        inArray(xdrs.iCustomer, db.select({ i: accessLocations.iCustomer }).from(accessLocations)),
        gte(xdrs.connectTime, prevStart.toUTC().toJSDate()),
        lt(xdrs.connectTime, nextStart.toUTC().toJSDate()),
      ),
    )
    .groupBy(day);
  const byDate = new Map(rows.map((r) => [r.d, r.total]));

  const series = (start: DateTime, days: number): MonthSeries => {
    const points = Array.from({ length: days }, (_, i) => {
      const d = i + 1;
      const key = start.set({ day: d }).toFormat("yyyy-MM-dd");
      return { day: d, amount: sumMoney([byDate.get(key) ?? "0"]) };
    });
    return { label: label(start), points, total: sumMoney(points.map((p) => p.amount)) };
  };

  const throughDay = nowSp.day;
  const current = series(curStart, throughDay);
  const previousFull = series(prevStart, prevStart.daysInMonth!);
  const samePeriodTotal = sumMoney(previousFull.points.filter((p) => p.day <= throughDay).map((p) => p.amount));
  const prevSame = Number(samePeriodTotal);
  const variationPct = prevSame > 0 ? ((Number(current.total) - prevSame) / prevSame) * 100 : null;

  return { current, previous: { ...previousFull, samePeriodTotal }, throughDay, variationPct };
}
