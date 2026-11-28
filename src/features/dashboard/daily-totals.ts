import { and, gte, inArray, lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations, xdrs } from "@/db/schema";
import { ZONE } from "@/lib/time";

/**
 * Soma por dia (America/Sao_Paulo) das chamadas efetuadas dos locais vinculados em [from, to).
 * Chave 'YYYY-MM-DD'; valor com 6 casas. Ajustes, créditos, recebidas e pernas internas não entram.
 */
export async function dailyTotals(db: Db, from: Date, to: Date): Promise<Map<string, string>> {
  // ZONE é uma constante do código (não vem de entrada de usuário): literal para o GROUP BY casar com o SELECT.
  const day = sql<string>`to_char(${xdrs.connectTime} at time zone ${sql.raw(`'${ZONE}'`)}, 'YYYY-MM-DD')`;
  const rows = await db
    .select({ d: day, total: sql<string>`sum(${xdrs.chargedAmount})::text` })
    .from(xdrs)
    .where(
      and(
        sql`${xdrs.kind} = 'call_out'`,
        inArray(xdrs.iCustomer, db.select({ i: accessLocations.iCustomer }).from(accessLocations)),
        gte(xdrs.connectTime, from),
        lt(xdrs.connectTime, to),
      ),
    )
    .groupBy(day);
  return new Map(rows.map((r) => [r.d, r.total]));
}
