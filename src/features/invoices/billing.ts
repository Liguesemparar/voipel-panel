import { and, asc, eq } from "drizzle-orm";
import { accessLocations, clients, invoices, syncRuns } from "@/db/schema";
import { generateInvoice, type InvoiceDeps } from "./service";
import { periodsDueForGeneration, type ClosedPeriod } from "./periods";

const LOCK_KEY = 7352002;

export type BillingResult = {
  skipped: boolean;
  runId?: string;
  generated: number;
  errors: { iCustomer: number; message: string }[];
};

/**
 * Gera as contas devidas agora: para cada cliente ativo com locais, os períodos que fecharam há ≥ 6 h (e ≤ 10 dias)
 * e ainda não têm conta. Seguro para rodar de hora em hora (idempotente); falhas são registradas e tentadas de novo.
 */
export async function runBilling(deps: InvoiceDeps, opts: { budgetMs?: number }): Promise<BillingResult> {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  const lockClient = await db.$client.connect();
  try {
    await lockClient.query("begin");
    const got = await lockClient.query("select pg_try_advisory_xact_lock($1) as ok", [LOCK_KEY]);
    if (!got.rows[0].ok) return { skipped: true, generated: 0, errors: [] };

    // Com o lock em mãos, uma execução de contas ainda 'em andamento' é resto de uma função que morreu.
    await db
      .update(syncRuns)
      .set({ status: "error", finishedAt: now(), errors: [{ iCustomer: 0, message: "execução interrompida (a função foi encerrada antes de terminar)" }] })
      .where(and(eq(syncRuns.status, "running"), eq(syncRuns.kind, "invoices")));

    const [run] = await db.insert(syncRuns).values({ kind: "invoices" }).returning();
    const errors: BillingResult["errors"] = [];
    let generated = 0;
    let budgetExhausted = false;

    try {
      const startedAt = now().getTime();
      const candidates: { clientId: string; clientName: string; period: ClosedPeriod }[] = [];
      const active = await db
        .selectDistinct({ id: clients.id, name: clients.name, startDay: clients.periodStartDay })
        .from(clients)
        .innerJoin(accessLocations, eq(accessLocations.clientId, clients.id))
        .where(eq(clients.active, true))
        .orderBy(asc(clients.name));
      for (const c of active) {
        for (const period of periodsDueForGeneration(now(), c.startDay)) {
          const existing = await db
            .select({ id: invoices.id })
            .from(invoices)
            .where(and(eq(invoices.clientId, c.id), eq(invoices.periodStart, period.period.startsAt)))
            .limit(1);
          if (existing.length === 0) candidates.push({ clientId: c.id, clientName: c.name, period });
        }
      }

      for (const cand of candidates) {
        if (opts.budgetMs !== undefined && now().getTime() - startedAt >= opts.budgetMs) {
          budgetExhausted = true;
          break;
        }
        try {
          await generateInvoice(deps, { clientId: cand.clientId, year: cand.period.year, month: cand.period.month, trigger: "cron", userId: null });
          generated += 1;
        } catch (e) {
          errors.push({ iCustomer: 0, message: `${cand.clientName} (${cand.period.label}): ${(e as Error).message}` });
        }
      }

      await db
        .update(syncRuns)
        .set({ finishedAt: new Date(), status: errors.length || budgetExhausted ? "partial" : "ok", fetched: generated, upserted: 0, errors })
        .where(eq(syncRuns.id, run.id));
      return { skipped: false, runId: run.id, generated, errors };
    } catch (e) {
      await db
        .update(syncRuns)
        .set({ finishedAt: new Date(), status: "error", fetched: generated, errors: [...errors, { iCustomer: 0, message: (e as Error).message }] })
        .where(eq(syncRuns.id, run.id));
      throw e;
    }
  } finally {
    await lockClient.query("rollback").catch(() => {}); // libera o lock transacional
    lockClient.release();
  }
}
