import { asc, eq, inArray } from "drizzle-orm";
import { accessLocations, syncRuns } from "@/db/schema";
import { syncCustomerXdrs, syncPoCustomers, type SyncDeps } from "./customer-sync";

export type RunSyncOptions = {
  kind: "hourly" | "on-demand" | "backfill";
  iCustomers?: number[];
  window?: { from: Date; to: Date };
  budgetMs?: number;
  concurrency?: number;
};

export type RunSyncResult = {
  skipped: boolean;
  runId?: string;
  fetched: number;
  upserted: number;
  errors: { iCustomer: number; message: string }[];
};

const LOCK_KEY = 7352001;

/** Sincroniza todos os customers vinculados a algum local (ou o subconjunto pedido). */
export async function runSync(deps: SyncDeps, opts: RunSyncOptions): Promise<RunSyncResult> {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  const lockClient = await db.$client.connect();
  try {
    const got = await lockClient.query("select pg_try_advisory_lock($1) as ok", [LOCK_KEY]);
    if (!got.rows[0].ok) return { skipped: true, fetched: 0, upserted: 0, errors: [] };

    const [run] = await db.insert(syncRuns).values({ kind: opts.kind }).returning();
    const errors: RunSyncResult["errors"] = [];
    let fetched = 0;
    let upserted = 0;
    let budgetExhausted = false;

    try {
      if (opts.kind === "hourly") {
        try {
          await syncPoCustomers(deps);
        } catch (e) {
          errors.push({ iCustomer: 0, message: `lista de customers: ${(e as Error).message}` });
        }
      }

      const rows = await db
        .selectDistinct({ iCustomer: accessLocations.iCustomer })
        .from(accessLocations)
        .where(opts.iCustomers ? inArray(accessLocations.iCustomer, opts.iCustomers) : undefined)
        .orderBy(asc(accessLocations.iCustomer));
      const queue = rows.map((r) => r.iCustomer);
      const startedAt = now().getTime();

      const worker = async () => {
        for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
          if (opts.budgetMs !== undefined && now().getTime() - startedAt >= opts.budgetMs) {
            budgetExhausted = true;
            return;
          }
          try {
            const r = await syncCustomerXdrs(deps, i, opts.window);
            fetched += r.fetched;
            upserted += r.upserted;
          } catch (e) {
            errors.push({ iCustomer: i, message: (e as Error).message });
          }
        }
      };
      await Promise.all(Array.from({ length: opts.concurrency ?? 4 }, worker));

      const status = errors.length || budgetExhausted ? "partial" : "ok";
      await db
        .update(syncRuns)
        .set({ finishedAt: new Date(), status, fetched, upserted, errors })
        .where(eq(syncRuns.id, run.id));
      return { skipped: false, runId: run.id, fetched, upserted, errors };
    } catch (e) {
      await db
        .update(syncRuns)
        .set({ finishedAt: new Date(), status: "error", fetched, upserted, errors: [...errors, { iCustomer: 0, message: (e as Error).message }] })
        .where(eq(syncRuns.id, run.id));
      throw e;
    }
  } finally {
    await lockClient.query("select pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    lockClient.release();
  }
}
