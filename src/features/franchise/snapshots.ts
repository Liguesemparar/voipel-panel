import { inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { franchiseSnapshots } from "@/db/schema";
import type { FranchiseUsage } from "./usage";

export type SnapshotLine = { account: string; usage: FranchiseUsage; fetchedAt: Date };

/** Última leitura boa de cada linha, guardada no banco: fallback da API externa quando o portal não responde. */
export type SnapshotStore = {
  load(accounts: string[]): Promise<Map<string, SnapshotLine>>;
  save(lines: SnapshotLine[]): Promise<void>;
};

type Payload = Omit<FranchiseUsage, "periodEnd"> & { periodEnd: string | null };

const toPayload = (u: FranchiseUsage): Payload => ({ ...u, periodEnd: u.periodEnd ? u.periodEnd.toISOString() : null });
const fromPayload = (p: Payload): FranchiseUsage => ({ ...p, periodEnd: p.periodEnd ? new Date(p.periodEnd) : null });

export function createSnapshotStore(db: Db): SnapshotStore {
  return {
    async load(accounts) {
      const out = new Map<string, SnapshotLine>();
      if (accounts.length === 0) return out;
      const rows = await db.select().from(franchiseSnapshots).where(inArray(franchiseSnapshots.account, accounts));
      for (const r of rows) out.set(r.account, { account: r.account, usage: fromPayload(r.payload as Payload), fetchedAt: r.fetchedAt });
      return out;
    },

    async save(lines) {
      if (lines.length === 0) return;
      await db
        .insert(franchiseSnapshots)
        .values(lines.map((l) => ({ account: l.account, payload: toPayload(l.usage), fetchedAt: l.fetchedAt })))
        .onConflictDoUpdate({
          target: franchiseSnapshots.account,
          set: { payload: sql`excluded.payload`, fetchedAt: sql`excluded.fetched_at` },
          // Uma leitura mais antiga (ex.: instância atrasada) nunca sobrescreve uma mais nova.
          setWhere: sql`${franchiseSnapshots.fetchedAt} <= excluded.fetched_at`,
        });
    },
  };
}
