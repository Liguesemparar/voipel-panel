import { count, gt, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations } from "@/db/schema";

/** Quantos locais vinculados ainda não têm o histórico completo desde `since` (cobertura nula ou posterior). */
export async function historyCoverage(db: Db, since: Date): Promise<{ total: number; missing: number }> {
  const [row] = await db
    .select({
      total: count(),
      missing: sql<number>`count(*) filter (where ${or(isNull(accessLocations.firstSyncedFrom), gt(accessLocations.firstSyncedFrom, since))})`,
    })
    .from(accessLocations);
  return { total: Number(row.total), missing: Number(row.missing) };
}
