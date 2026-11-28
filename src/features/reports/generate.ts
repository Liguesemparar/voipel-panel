import { eq } from "drizzle-orm";
import { DateTime } from "luxon";
import { accessLocations, clients, reports } from "@/db/schema";
import type { SyncDeps } from "@/features/sync/customer-sync";
import { getReportSettings, toBranding } from "@/features/settings/report-settings";
import { runSync } from "@/features/sync/run-sync";
import { formatSaoPaulo, periodStartingIn, ZONE } from "@/lib/time";
import { buildReportData } from "./build-report";
import { renderReportPdf } from "./pdf/render";
import type { ReportData } from "./types";

export class SyncFailedError extends Error {
  constructor(readonly errors: { iCustomer: number; message: string }[]) {
    super(`Falha ao sincronizar com o PortaOne: ${errors.map((e) => `#${e.iCustomer}: ${e.message}`).join("; ")}`);
    this.name = "SyncFailedError";
  }
}

export class SyncBusyError extends Error {
  constructor() {
    super("Outra sincronização está em andamento");
    this.name = "SyncBusyError";
  }
}

export class ClientNotFoundError extends Error {
  constructor() {
    super("Cliente não encontrado");
    this.name = "ClientNotFoundError";
  }
}

export type GenerateDeps = SyncDeps & { sleep?: (ms: number) => Promise<void>; busyRetries?: number };

/** Períodos oferecidos na tela: o corrente (que contém "agora") e os `count - 1` anteriores. */
export function selectablePeriods(now: Date, startDay: number, count = 2): { label: string; year: number; month: number }[] {
  const sp = DateTime.fromJSDate(now, { zone: ZONE });
  let year = sp.year;
  let month = sp.month;
  if (periodStartingIn(year, month, startDay).startsAt > now) ({ year, month } = prevMonth(year, month));
  const list = [{ year, month }];
  while (list.length < count) list.push(prevMonth(list.at(-1)!.year, list.at(-1)!.month));
  return list.map(({ year, month }) => {
    const p = periodStartingIn(year, month, startDay);
    const last = p.lastDay.split("-").reverse().join("/");
    return { label: `${formatSaoPaulo(p.startsAt).slice(0, 10)} a ${last}`, year, month };
  });
}

const prevMonth = (year: number, month: number) => (month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 });

/**
 * Gera o relatório: sincroniza o cliente/período inteiro na hora (nunca gera PDF parcial),
 * lê os saldos, monta os dados, renderiza o PDF e registra a geração.
 */
export async function generateReport(
  deps: GenerateDeps,
  input: { clientId: string; year: number; month: number; userId: string },
): Promise<{ pdf: Buffer; data: ReportData }> {
  const { db, po } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const [client] = await db.select().from(clients).where(eq(clients.id, input.clientId));
  if (!client) throw new ClientNotFoundError();
  const period = periodStartingIn(input.year, input.month, client.periodStartDay);
  const locs = await db.select().from(accessLocations).where(eq(accessLocations.clientId, client.id));
  const iCustomers = locs.map((l) => l.iCustomer);

  if (iCustomers.length > 0) {
    const window = { from: period.startsAt, to: new Date(Math.min(period.endsAt.getTime(), now.getTime())) };
    const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const maxRetries = deps.busyRetries ?? 10;
    for (let attempt = 0; ; attempt++) {
      const result = await runSync(deps, { kind: "on-demand", iCustomers, window });
      if (!result.skipped) {
        if (result.errors.length > 0) throw new SyncFailedError(result.errors);
        break;
      }
      if (attempt >= maxRetries) throw new SyncBusyError();
      await sleep(2000);
    }
  }

  const balances = new Map<number, string>();
  await Promise.all(
    iCustomers.map(async (i) => {
      try {
        const info = await po.getCustomerInfo(i);
        balances.set(i, Number(info.balance).toFixed(6));
      } catch {
        /* saldo é informativo: sem ele o relatório sai sem a linha de saldo */
      }
    }),
  );

  const branding = toBranding(await getReportSettings(db));
  const data = await buildReportData(db, { clientId: client.id, period, balances, branding, now: () => now });
  const pdf = await renderReportPdf(data);
  await db.insert(reports).values({
    clientId: client.id,
    periodStart: period.startsAt,
    periodEnd: period.endsAt,
    totals: data.totals,
    createdBy: input.userId,
  });
  return { pdf, data };
}
