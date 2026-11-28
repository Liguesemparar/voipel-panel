import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations, poCustomers, syncState } from "@/db/schema";
import { historyStart } from "@/lib/time";
import type { PortaOneClient } from "@/lib/portaone/client";
import { upsertXdrs } from "./upsert";

export type SyncDeps = { db: Db; po: PortaOneClient; now?: () => Date };

const OVERLAP_MS = 3 * 60 * 60 * 1000;

/**
 * Sincroniza os XDRs de um customer. Sem `win`: incremental a partir do cursor (−3 h de
 * sobreposição) ou da segunda-feira da semana do dia 1º do mês anterior, e só então avança o cursor. Com `win`: busca exatamente a janela
 * e não mexe no cursor.
 */
export async function syncCustomerXdrs(
  deps: SyncDeps,
  iCustomer: number,
  win?: { from: Date; to: Date },
): Promise<{ fetched: number; upserted: number }> {
  const { db, po } = deps;
  const now = (deps.now ?? (() => new Date()))();
  let from: Date;
  let to: Date;
  if (win) {
    ({ from, to } = win);
  } else {
    const [state] = await db.select().from(syncState).where(eq(syncState.iCustomer, iCustomer));
    from = state ? new Date(state.syncedTo.getTime() - OVERLAP_MS) : historyStart(now);
    to = now;
  }
  const list = await po.getXdrs({ iCustomer, from, to });
  const upserted = await upsertXdrs(db, list);
  // A cobertura do histórico só cresce depois de uma sincronização bem-sucedida (nunca encolhe).
  await db
    .update(accessLocations)
    .set({ firstSyncedFrom: sql`least(coalesce(${accessLocations.firstSyncedFrom}, ${from.toISOString()}::timestamptz), ${from.toISOString()}::timestamptz)` })
    .where(eq(accessLocations.iCustomer, iCustomer));
  if (!win) {
    await db
      .insert(syncState)
      .values({ iCustomer, syncedTo: to })
      .onConflictDoUpdate({ target: syncState.iCustomer, set: { syncedTo: to } });
  }
  return { fetched: list.length, upserted };
}

const CREDENTIAL_KEY = /pass(word)?|token|secret/i;

/** O registro bruto do customer pode trazer credenciais de self-care; elas nunca vão para o nosso banco. */
function withoutCredentials(c: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(c).filter(([k]) => !CREDENTIAL_KEY.test(k)));
}

/** Atualiza o espelho local de customers do PortaOne. */
export async function syncPoCustomers(deps: Pick<SyncDeps, "db" | "po">): Promise<number> {
  const list = await deps.po.getCustomerList();
  for (const c of list) {
    const values = {
      iCustomer: c.i_customer,
      name: c.name,
      companyname: c.companyname ?? null,
      balance: c.balance == null || Number.isNaN(Number(c.balance)) ? null : Number(c.balance).toFixed(6),
      billStatus: c.bill_status ?? null,
      raw: withoutCredentials(c),
      syncedAt: new Date(),
    };
    await deps.db
      .insert(poCustomers)
      .values(values)
      .onConflictDoUpdate({ target: poCustomers.iCustomer, set: { ...values } });
  }
  return list.length;
}
