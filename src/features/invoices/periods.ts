import { DateTime } from "luxon";
import { formatSaoPaulo, periodStartingIn, ZONE, type Period } from "@/lib/time";

/** A conta é gerada depois que o período fecha, dando tempo para os últimos registros chegarem. */
export const INVOICE_GENERATE_AFTER_HOURS = 6;
/** O job só olha períodos que fecharam há no máximo isto (não inunda de contas antigas no primeiro uso). */
export const INVOICE_LOOKBACK_DAYS = 10;

export type ClosedPeriod = { period: Period; year: number; month: number; label: string };

const prev = (year: number, month: number) => (month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 });

const info = (year: number, month: number, startDay: number): ClosedPeriod => {
  const period = periodStartingIn(year, month, startDay);
  const last = period.lastDay.split("-").reverse().join("/");
  return { period, year, month, label: `${formatSaoPaulo(period.startsAt).slice(0, 10)} a ${last}` };
};

/** Mês em que começa o período corrente (o que contém `now`). */
function currentMonth(now: Date, startDay: number) {
  const sp = DateTime.fromJSDate(now, { zone: ZONE });
  const cur = { year: sp.year, month: sp.month };
  return periodStartingIn(cur.year, cur.month, startDay).startsAt > now ? prev(cur.year, cur.month) : cur; // o corrente pode ter começado no mês anterior
}

function walkBack(from: { year: number; month: number }, count: number, startDay: number): ClosedPeriod[] {
  const result: ClosedPeriod[] = [];
  let m = from;
  while (result.length < count) {
    result.push(info(m.year, m.month, startDay));
    m = prev(m.year, m.month);
  }
  return result;
}

/** Períodos já encerrados (fim ≤ agora), do mais recente para o mais antigo. */
export function closedPeriods(now: Date, startDay: number, count: number): ClosedPeriod[] {
  const cur = currentMonth(now, startDay);
  return walkBack(prev(cur.year, cur.month), count, startDay); // o corrente ainda está aberto
}

/** O período corrente (aberto) e os anteriores, do mais recente para o mais antigo. */
export function recentPeriods(now: Date, startDay: number, count: number): ClosedPeriod[] {
  return walkBack(currentMonth(now, startDay), count, startDay);
}

/** Períodos prontos para gerar a conta agora: fecharam há ≥ 6 h e há ≤ 10 dias. */
export function periodsDueForGeneration(now: Date, startDay: number): ClosedPeriod[] {
  const hour = 3_600_000;
  const day = 24 * hour;
  return closedPeriods(now, startDay, 2).filter((p) => {
    const closedFor = now.getTime() - p.period.endsAt.getTime();
    return closedFor >= INVOICE_GENERATE_AFTER_HOURS * hour && closedFor <= INVOICE_LOOKBACK_DAYS * day;
  });
}
