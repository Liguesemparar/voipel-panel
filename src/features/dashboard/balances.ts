import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations, clients, poCustomers } from "@/db/schema";
import type { BillingType } from "@/features/clients/billing";
import { negateMoney, sumMoney } from "@/lib/money";

export type LocationBalance = { iCustomer: number; name: string; available: string | null };

export type ClientBalance = {
  clientId: string;
  name: string;
  billingType: BillingType;
  /** Saldo mínimo POR LOCAL (R$); null = sem alerta configurado. */
  minBalance: string | null;
  /** Soma dos saldos disponíveis dos locais com saldo conhecido. */
  total: string;
  /** Do menor para o maior saldo; locais sem saldo conhecido vão para o fim. */
  locations: LocationBalance[];
  lowest: LocationBalance | null;
  /** low: algum local abaixo do mínimo · ok: mínimo definido e respeitado · unset: sem mínimo definido. */
  status: "low" | "ok" | "unset";
  belowCount: number;
  /** Atualização mais antiga do saldo entre os customers do cliente. */
  updatedAt: Date | null;
};

const num = (v: string | null) => (v === null ? Number.POSITIVE_INFINITY : Number(v));

/**
 * Saldo disponível por cliente (pré e pós): `−balance` do customer no PortaOne (todos têm limite de crédito 0),
 * por local e somado no cliente. A suspensão acontece por customer, por isso o alerta é por local.
 */
export async function clientBalances(db: Db): Promise<ClientBalance[]> {
  const rows = await db
    .select({
      clientId: clients.id,
      clientName: clients.name,
      billingType: clients.billingType,
      minBalance: clients.minBalance,
      location: accessLocations.name,
      sortOrder: accessLocations.sortOrder,
      iCustomer: accessLocations.iCustomer,
      balance: poCustomers.balance,
      syncedAt: poCustomers.syncedAt,
    })
    .from(accessLocations)
    .innerJoin(clients, eq(clients.id, accessLocations.clientId))
    .innerJoin(poCustomers, eq(poCustomers.iCustomer, accessLocations.iCustomer))
    .where(and(eq(clients.active, true)))
    .orderBy(asc(clients.name), asc(accessLocations.sortOrder));

  const byClient = new Map<string, typeof rows>();
  for (const r of rows) byClient.set(r.clientId, [...(byClient.get(r.clientId) ?? []), r]);

  const result: ClientBalance[] = [...byClient.values()].map((list) => {
    const first = list[0];
    const locations: LocationBalance[] = list
      .map((r) => ({ iCustomer: r.iCustomer, name: r.location, available: r.balance === null ? null : sumMoney([negateMoney(r.balance)]) }))
      .sort((a, b) => num(a.available) - num(b.available));
    const known = locations.filter((l) => l.available !== null);
    const min = first.minBalance;
    const belowCount = min === null ? 0 : known.filter((l) => Number(l.available) < Number(min)).length;
    return {
      clientId: first.clientId,
      name: first.clientName,
      billingType: first.billingType === "postpaid" ? "postpaid" : "prepaid",
      minBalance: min,
      total: sumMoney(known.map((l) => l.available!)),
      locations,
      lowest: known[0] ?? null,
      status: min === null ? "unset" : belowCount > 0 ? "low" : "ok",
      belowCount,
      updatedAt: new Date(Math.min(...list.map((r) => r.syncedAt.getTime()))),
    };
  });

  return result.sort((a, b) => {
    const risk = (c: ClientBalance) => (c.status === "low" ? 0 : 1);
    return risk(a) - risk(b) || b.belowCount - a.belowCount || num(a.lowest?.available ?? null) - num(b.lowest?.available ?? null) || a.name.localeCompare(b.name);
  });
}

/** Clientes com algum local abaixo do saldo mínimo (os que pedem ação), na ordem recebida (os mais críticos primeiro). */
export function lowBalanceClients(rows: ClientBalance[]): ClientBalance[] {
  return rows.filter((r) => r.status === "low");
}
