import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations, clients, poCustomers, xdrs } from "@/db/schema";
import { DEFAULT_REPORT_SETTINGS, toBranding } from "@/features/settings/report-settings";
import { negateMoney, sumMoney } from "@/lib/money";
import { dueDate, type Period } from "@/lib/time";
import type { CallRow, MoneyRow, ReportBranding, ReportData, ReportLocation } from "./types";

const isPrepaid = (poName: string) =>
  poName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .startsWith("pre");

type XdrRow = typeof xdrs.$inferSelect;

const toCall = (r: XdrRow): CallRow => ({
  connectTime: r.connectTime,
  accountId: r.accountId,
  cli: r.cli,
  cld: r.cld,
  description: r.description,
  seconds: r.chargedQuantity ?? 0,
  amount: r.chargedAmount,
});

const toMoney = (r: XdrRow): MoneyRow => ({ at: r.connectTime, label: r.cld ?? "", amount: r.chargedAmount });

/**
 * Monta os dados do relatório a partir do banco (nunca recalcula tarifa).
 * `balances`: `balance` bruto do PortaOne por customer; o saldo mostrado é `−balance` só para pré-pagos.
 */
export async function buildReportData(
  db: Db,
  input: { clientId: string; period: Period; balances: Map<number, string>; branding?: ReportBranding; now?: () => Date },
): Promise<ReportData> {
  const { clientId, period, balances } = input;
  const [client] = await db.select().from(clients).where(eq(clients.id, clientId));
  if (!client) throw new Error("Cliente não encontrado");

  const locs = await db
    .select({
      name: accessLocations.name,
      iCustomer: accessLocations.iCustomer,
      poName: poCustomers.name,
    })
    .from(accessLocations)
    .innerJoin(poCustomers, eq(poCustomers.iCustomer, accessLocations.iCustomer))
    .where(eq(accessLocations.clientId, clientId))
    .orderBy(asc(accessLocations.sortOrder));

  const rows = locs.length
    ? await db
        .select()
        .from(xdrs)
        .where(
          and(
            inArray(xdrs.iCustomer, locs.map((l) => l.iCustomer)),
            gte(xdrs.connectTime, period.startsAt),
            lt(xdrs.connectTime, period.endsAt),
          ),
        )
        .orderBy(asc(xdrs.connectTime), asc(xdrs.iXdr))
    : [];

  const locations: ReportLocation[] = locs.map((l) => {
    const mine = rows.filter((r) => r.iCustomer === l.iCustomer);
    const kind = (k: string) => mine.filter((r) => r.kind === k);
    const outgoing = kind("call_out").map(toCall);
    const adjustments = kind("adjustment").map(toMoney);
    const calls = sumMoney(outgoing.map((c) => c.amount));
    const adj = sumMoney(adjustments.map((a) => a.amount));
    const raw = balances.get(l.iCustomer);
    return {
      name: l.name,
      iCustomer: l.iCustomer,
      balance: raw !== undefined && isPrepaid(l.poName) ? negateMoney(raw) : null,
      outgoing,
      incoming: kind("call_in").map(toCall),
      adjustments,
      credits: kind("credit").map(toMoney),
      totals: { calls, adjustments: adj, subtotal: sumMoney([calls, adj]) },
    };
  });

  const other = rows.filter((r) => r.kind === "other" && Number(r.chargedAmount) !== 0);
  const calls = sumMoney(locations.map((l) => l.totals.calls));
  const adjustments = sumMoney(locations.map((l) => l.totals.adjustments));
  return {
    client: { name: client.name },
    period,
    dueDate: dueDate(period, client.dueOffsetDays),
    generatedAt: (input.now ?? (() => new Date()))(),
    locations,
    branding: input.branding ?? toBranding(DEFAULT_REPORT_SETTINGS),
    totals: {
      calls,
      adjustments,
      total: sumMoney([calls, adjustments]),
      credits: sumMoney(locations.flatMap((l) => l.credits.map((c) => c.amount))),
    },
    unclassified: { count: other.length, total: sumMoney(other.map((r) => r.chargedAmount)) },
  };
}
