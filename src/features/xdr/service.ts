import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations, clients, syncState, xdrs } from "@/db/schema";
import type { BillingType } from "@/features/clients/billing";
import type { XdrKind } from "@/lib/portaone/classify";
import { sumMoney } from "@/lib/money";
import type { Period } from "@/lib/time";

export const ALL_KINDS: XdrKind[] = ["call_out", "call_in", "call_internal", "adjustment", "credit"];
/** O que o usuário vê por padrão: tudo que aparece no extrato (sem as pernas internas, que são técnicas). */
export const DEFAULT_KINDS: XdrKind[] = ["call_out", "call_in", "adjustment", "credit"];

export type XdrFilters = {
  clientId: string;
  period: Period;
  iCustomer?: number;
  kinds?: XdrKind[];
  q?: string;
  page?: number;
  pageSize?: number;
};

export type XdrViewRow = {
  iXdr: number;
  connectTime: Date;
  locationName: string;
  iCustomer: number;
  kind: XdrKind;
  accountId: string | null;
  cli: string | null;
  cld: string | null;
  description: string | null;
  seconds: number;
  amount: string;
};

export type XdrSummary = Record<XdrKind, { count: number; amount: string }>;

export type XdrListResult = {
  rows: XdrViewRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: XdrSummary;
  /** Tipo do cliente: no pós-pago os créditos (recargas) não são listados nem somados. */
  billingType: BillingType;
  /** Menor ponto sincronizado entre os locais; `null` se algum local ainda não foi sincronizado. */
  syncedTo: Date | null;
};

const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

const emptySummary = (): XdrSummary =>
  Object.fromEntries(ALL_KINDS.map((k) => [k, { count: 0, amount: "0.000000" }])) as XdrSummary;

export async function listXdrs(db: Db, f: XdrFilters): Promise<XdrListResult> {
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(f.pageSize ?? 50)));
  const [client] = await db.select({ billingType: clients.billingType }).from(clients).where(eq(clients.id, f.clientId));
  const billingType: BillingType = client?.billingType === "postpaid" ? "postpaid" : "prepaid";
  const allowed = (k: XdrKind) => billingType === "prepaid" || k !== "credit"; // pós-pago: recargas não fazem parte da fatura
  const requested = (f.kinds?.length ? f.kinds : DEFAULT_KINDS).filter(allowed);
  const kinds = requested.length ? requested : [];

  const locs = await db
    .select({ iCustomer: accessLocations.iCustomer, name: accessLocations.name })
    .from(accessLocations)
    .where(eq(accessLocations.clientId, f.clientId))
    .orderBy(asc(accessLocations.sortOrder));
  const wanted = f.iCustomer === undefined ? locs : locs.filter((l) => l.iCustomer === f.iCustomer);
  const empty: XdrListResult = { rows: [], total: 0, page, pageSize, summary: emptySummary(), billingType, syncedTo: null };
  if (wanted.length === 0) return empty;
  const names = new Map(locs.map((l) => [l.iCustomer, l.name]));

  const term = f.q?.trim();
  const base: SQL[] = [
    inArray(xdrs.iCustomer, wanted.map((l) => l.iCustomer)),
    gte(xdrs.connectTime, f.period.startsAt),
    lt(xdrs.connectTime, f.period.endsAt),
  ];
  if (term) {
    const like = `%${escapeLike(term)}%`;
    base.push(or(ilike(xdrs.cli, like), ilike(xdrs.cld, like), ilike(xdrs.accountId, like), ilike(xdrs.description, like))!);
  }

  const [{ n: total }] = await db
    .select({ n: count() })
    .from(xdrs)
    .where(and(...base, inArray(xdrs.kind, kinds)));

  const rows = await db
    .select()
    .from(xdrs)
    .where(and(...base, inArray(xdrs.kind, kinds)))
    .orderBy(desc(xdrs.connectTime), desc(xdrs.iXdr))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const grouped = (await db
    .select({ kind: xdrs.kind, n: count(), total: sql<string>`coalesce(sum(${xdrs.chargedAmount}), 0)::text` })
    .from(xdrs)
    .where(and(...base))
    .groupBy(xdrs.kind)).filter((g) => allowed(g.kind as XdrKind));
  const summary = emptySummary();
  for (const g of grouped) {
    if (g.kind in summary) summary[g.kind as XdrKind] = { count: Number(g.n), amount: sumMoney([g.total]) };
  }

  const cursors = await db
    .select({ iCustomer: syncState.iCustomer, syncedTo: syncState.syncedTo })
    .from(syncState)
    .where(inArray(syncState.iCustomer, wanted.map((l) => l.iCustomer)));
  const syncedTo =
    cursors.length === wanted.length ? new Date(Math.min(...cursors.map((c) => c.syncedTo.getTime()))) : null;

  return {
    rows: rows.map((r) => ({
      iXdr: r.iXdr,
      connectTime: r.connectTime,
      locationName: names.get(r.iCustomer) ?? String(r.iCustomer),
      iCustomer: r.iCustomer,
      kind: r.kind as XdrKind,
      accountId: r.accountId,
      cli: r.cli,
      cld: r.cld,
      description: r.description,
      seconds: r.chargedQuantity ?? 0,
      amount: r.chargedAmount,
    })),
    total: Number(total),
    page,
    pageSize,
    summary,
    billingType,
    syncedTo,
  };
}
