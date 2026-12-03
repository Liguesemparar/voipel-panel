import { and, asc, desc, eq, lt, max } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations, clients, invoices } from "@/db/schema";
import { buildReportData } from "@/features/reports/build-report";
import { renderReportPdf } from "@/features/reports/pdf/render";
import { getReportSettings, toBranding } from "@/features/settings/report-settings";
import type { SyncDeps } from "@/features/sync/customer-sync";
import { runSync } from "@/features/sync/run-sync";
import type { ReportData } from "@/features/reports/types";
import { dueDate, periodStartingIn, type Period } from "@/lib/time";
import { ClientNotFoundError, InvoiceExistsError, NoLocationsError, PeriodOpenError, SyncBusyError, SyncFailedError } from "./errors";
import { closedPeriods, periodsDueForGeneration, type ClosedPeriod } from "./periods";
import type { InvoiceStorage } from "./storage";

export type Invoice = typeof invoices.$inferSelect;
export type InvoiceDeps = SyncDeps & { storage: InvoiceStorage; sleep?: (ms: number) => Promise<void>; busyRetries?: number };

export type GenerateInvoiceInput = {
  clientId: string;
  /** Mês em que o período começa (como no resto do app). */
  year: number;
  month: number;
  trigger: "cron" | "manual";
  userId?: string | null;
  /** Cria a próxima versão em vez de falhar se já existe conta para o período. */
  regenerate?: boolean;
};

const isUniqueViolation = (err: unknown) => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
};

/**
 * Sincroniza o período INTEIRO (nunca monta com dados parciais), lê os saldos, monta os dados e renderiza o PDF.
 * Não grava nada: usado pela geração da conta e pela conferência com valores de referência.
 */
export async function buildInvoiceDocument(
  deps: InvoiceDeps,
  client: typeof clients.$inferSelect,
  period: Period,
  iCustomers: number[],
): Promise<{ data: ReportData; pdf: Buffer }> {
  const { db, po } = deps;
  const now = (deps.now ?? (() => new Date()))();
  // Sincroniza o período inteiro; se outra sincronização estiver rodando, espera um pouco.
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxRetries = deps.busyRetries ?? 10;
  for (let attempt = 0; ; attempt++) {
    const result = await runSync(deps, { kind: "on-demand", iCustomers, window: { from: period.startsAt, to: period.endsAt } });
    if (!result.skipped) {
      if (result.errors.length > 0) throw new SyncFailedError(result.errors);
      break;
    }
    if (attempt >= maxRetries) throw new SyncBusyError();
    await sleep(2000);
  }

  const balances = new Map<number, string>();
  await Promise.all(
    iCustomers.map(async (i) => {
      try {
        const info = await po.getCustomerInfo(i);
        balances.set(i, Number(info.balance).toFixed(6));
      } catch {
        /* saldo é informativo: sem ele a conta sai sem a linha de saldo */
      }
    }),
  );

  const branding = toBranding(await getReportSettings(db));
  const data = await buildReportData(db, { clientId: client.id, period, balances, branding, now: () => now });
  const pdf = await renderReportPdf(data);

  return { data, pdf };
}

/**
 * Gera a conta de um período FECHADO: sincroniza o período inteiro (nunca gera com dados parciais), monta e
 * renderiza o PDF, arquiva no storage e registra. Em qualquer falha não fica registro nem arquivo órfão.
 */
export async function generateInvoice(deps: InvoiceDeps, input: GenerateInvoiceInput): Promise<Invoice> {
  const { db, storage } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const [client] = await db.select().from(clients).where(eq(clients.id, input.clientId));
  if (!client) throw new ClientNotFoundError();
  const period = periodStartingIn(input.year, input.month, client.periodStartDay);
  if (period.endsAt > now) throw new PeriodOpenError();

  const locs = await db.select().from(accessLocations).where(eq(accessLocations.clientId, client.id));
  if (locs.length === 0) throw new NoLocationsError();
  const iCustomers = locs.map((l) => l.iCustomer);

  const [{ last }] = await db
    .select({ last: max(invoices.revision) })
    .from(invoices)
    .where(and(eq(invoices.clientId, client.id), eq(invoices.periodStart, period.startsAt)));
  if (last !== null && !input.regenerate) throw new InvoiceExistsError();
  const revision = (last ?? 0) + 1;

  const { data, pdf } = await buildInvoiceDocument(deps, client, period, iCustomers);

  const key = `invoices/${client.id}/${period.startsAt.toISOString().slice(0, 10)}_r${revision}.pdf`;
  await storage.put(key, pdf);
  try {
    const [row] = await db
      .insert(invoices)
      .values({
        clientId: client.id,
        periodStart: period.startsAt,
        periodEnd: period.endsAt,
        dueDate: client.billingType === "postpaid" ? dueDate(period, client.dueOffsetDays) : null,
        revision,
        trigger: input.trigger,
        totals: data.totals,
        storageKey: key,
        sizeBytes: pdf.length,
        generatedBy: input.userId ?? null,
      })
      .returning();
    if (revision > 1) {
      // Versões anteriores que ainda aguardavam revisão foram substituídas: saem da fila de envio.
      await db
        .update(invoices)
        .set({ sendStatus: "ignored", reviewedAt: now })
        .where(and(eq(invoices.clientId, client.id), eq(invoices.periodStart, period.startsAt), eq(invoices.sendStatus, "pending"), lt(invoices.revision, revision)));
    }
    return row;
  } catch (e) {
    if (isUniqueViolation(e)) throw new InvoiceExistsError(); // outra execução gerou a mesma versão no meio tempo
    throw e;
  }
}

export async function getInvoice(db: Db, id: string): Promise<(Invoice & { clientName: string }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({ inv: invoices, clientName: clients.name })
    .from(invoices)
    .innerJoin(clients, eq(clients.id, invoices.clientId))
    .where(eq(invoices.id, id));
  return row ? { ...row.inv, clientName: row.clientName } : null;
}

/** Contas de um cliente: período mais novo primeiro; no mesmo período, versão mais nova primeiro. */
export async function listClientInvoices(db: Db, clientId: string): Promise<Invoice[]> {
  return db.select().from(invoices).where(eq(invoices.clientId, clientId)).orderBy(desc(invoices.periodStart), desc(invoices.revision));
}

export type InvoiceListRow = Invoice & { clientName: string; billingType: string };

/** Últimas contas geradas de todos os clientes. */
export async function listInvoices(db: Db, opts: { limit: number }): Promise<InvoiceListRow[]> {
  const rows = await db
    .select({ inv: invoices, clientName: clients.name, billingType: clients.billingType })
    .from(invoices)
    .innerJoin(clients, eq(clients.id, invoices.clientId))
    .orderBy(desc(invoices.generatedAt))
    .limit(opts.limit);
  return rows.map((r) => ({ ...r.inv, clientName: r.clientName, billingType: r.billingType }));
}

/** Períodos fechados (dos últimos `count`) em que o cliente ainda não tem conta. */
export async function missingInvoices(db: Db, clientId: string, now: Date, count: number): Promise<ClosedPeriod[]> {
  const [client] = await db.select().from(clients).where(eq(clients.id, clientId));
  if (!client) return [];
  const have = new Set((await db.select({ s: invoices.periodStart }).from(invoices).where(eq(invoices.clientId, clientId))).map((r) => r.s.getTime()));
  return closedPeriods(now, client.periodStartDay, count).filter((p) => !have.has(p.period.startsAt.getTime()));
}

export type PendingInvoice = { clientId: string; clientName: string; billingType: string; label: string; year: number; month: number; auto: boolean };

/**
 * Contas que faltam: períodos fechados (dos 2 últimos) sem conta, de clientes ativos com locais.
 * `auto`: o cron vai gerar sozinho (dentro da janela); senão só manualmente.
 */
export async function pendingInvoices(db: Db, now: Date): Promise<PendingInvoice[]> {
  const active = await db
    .selectDistinct({ id: clients.id, name: clients.name, startDay: clients.periodStartDay, billingType: clients.billingType })
    .from(clients)
    .innerJoin(accessLocations, eq(accessLocations.clientId, clients.id))
    .where(eq(clients.active, true))
    .orderBy(asc(clients.name));
  const have = new Set((await db.select({ c: invoices.clientId, s: invoices.periodStart }).from(invoices)).map((r) => `${r.c}|${r.s.getTime()}`));
  const out: PendingInvoice[] = [];
  for (const c of active) {
    const due = new Set(periodsDueForGeneration(now, c.startDay).map((p) => p.period.startsAt.getTime()));
    for (const p of closedPeriods(now, c.startDay, 2)) {
      if (have.has(`${c.id}|${p.period.startsAt.getTime()}`)) continue;
      out.push({ clientId: c.id, clientName: c.name, billingType: c.billingType, label: p.label, year: p.year, month: p.month, auto: due.has(p.period.startsAt.getTime()) });
    }
  }
  return out;
}
