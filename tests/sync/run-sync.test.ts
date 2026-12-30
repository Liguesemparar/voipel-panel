import { describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { accessLocations, clients, poCustomers, syncRuns, syncState, xdrs } from "@/db/schema";
import { runSync } from "@/features/sync/run-sync";
import type { PortaOneClient } from "@/lib/portaone/client";
import type { PoCustomer, PoXdr } from "@/lib/portaone/types";
import * as f from "../fixtures/xdrs";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const NOW = new Date("2026-11-28T15:00:00Z");

async function seed(linked: number[], unlinked: number[] = []) {
  const all = [...linked, ...unlinked];
  await t.db.insert(poCustomers).values(all.map((i) => ({ iCustomer: i, name: `Customer ${i}` })));
  const [c] = await t.db.insert(clients).values({ name: "Cliente" }).returning();
  await t.db.insert(accessLocations).values(linked.map((i) => ({ clientId: c.id, name: `L${i}`, iCustomer: i })));
  return all;
}

function po(handler: (iCustomer: number) => Promise<PoXdr[]>, all: number[]): PortaOneClient {
  return {
    async getCustomerList() {
      return all.map((i) => ({ i_customer: i, name: `Customer ${i}`, balance: 0 }) as PoCustomer);
    },
    async getCustomerInfo() {
      throw new Error("não usado");
    },
    async getXdrs({ iCustomer }) {
      return handler(iCustomer);
    },
  };
}

const xdrFor = (iCustomer: number): PoXdr => ({ ...f.outFixed, i_xdr: iCustomer * 10, i_customer: iCustomer });

describe("runSync", () => {
  it("sincroniza só customers vinculados a um local", async () => {
    const all = await seed([1, 2], [3]);
    const asked: number[] = [];
    const res = await runSync(
      { db: t.db, po: po(async (i) => (asked.push(i), [xdrFor(i)]), all), now: () => NOW },
      { kind: "hourly" },
    );
    expect(asked.sort()).toEqual([1, 2]);
    expect(res).toMatchObject({ skipped: false, fetched: 2, upserted: 2, errors: [] });
    expect(await t.db.select().from(xdrs)).toHaveLength(2);
  });

  it("falha de um customer não derruba os demais e fica registrada", async () => {
    const all = await seed([1, 2, 3]);
    const res = await runSync(
      {
        db: t.db,
        po: po(async (i) => {
          if (i === 2) throw new Error("customer 2 quebrou");
          return [xdrFor(i)];
        }, all),
        now: () => NOW,
      },
      { kind: "hourly" },
    );
    expect(res.errors).toEqual([{ iCustomer: 2, message: "customer 2 quebrou" }]);
    expect(await t.db.select().from(xdrs)).toHaveLength(2);
    const [run] = await t.db.select().from(syncRuns).where(eq(syncRuns.id, res.runId!));
    expect(run.status).toBe("partial");
    expect(run.errors).toEqual([{ iCustomer: 2, message: "customer 2 quebrou" }]);
    expect(run.finishedAt).not.toBeNull();
  });

  it("execução simultânea é ignorada (lock)", async () => {
    const all = await seed([1]);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = po(async (i) => (await gate, [xdrFor(i)]), all);
    const first = runSync({ db: t.db, po: slow, now: () => NOW }, { kind: "hourly" });
    await new Promise((r) => setTimeout(r, 200));
    const second = await runSync({ db: t.db, po: slow, now: () => NOW }, { kind: "hourly" });
    expect(second.skipped).toBe(true);
    release();
    expect((await first).skipped).toBe(false);
  });

  it("estourado o orçamento de tempo, não inicia novos customers nem avança seus cursores", async () => {
    const all = await seed([1, 2, 3]);
    let clock = NOW.getTime();
    const res = await runSync(
      {
        db: t.db,
        po: po(async (i) => ((clock += 100), [xdrFor(i)]), all),
        now: () => new Date(clock),
      },
      { kind: "hourly", budgetMs: 150, concurrency: 1 },
    );
    expect(res.upserted).toBe(2);
    const states = await t.db.select().from(syncState);
    expect(states.map((s) => s.iCustomer).sort()).toEqual([1, 2]);
    const [run] = await t.db.select().from(syncRuns);
    expect(run.status).toBe("partial");
  });

  it("restringe a customers e janela explícitos (sob demanda)", async () => {
    const all = await seed([1, 2]);
    const seen: number[] = [];
    await runSync(
      { db: t.db, po: po(async (i) => (seen.push(i), []), all), now: () => NOW },
      {
        kind: "on-demand",
        iCustomers: [2],
        window: { from: new Date("2026-10-26T03:00:00Z"), to: new Date("2026-11-26T03:00:00Z") },
      },
    );
    expect(seen).toEqual([2]);
    expect(await t.db.select().from(syncState)).toHaveLength(0);
  });

  it("o lock é transacional (seguro atrás de pooler em modo transação, como o do Neon)", async () => {
    const all = await seed([1]);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = po(async (i) => (await gate, [xdrFor(i)]), all);
    const running = runSync({ db: t.db, po: slow, now: () => NOW }, { kind: "hourly" });
    await new Promise((r) => setTimeout(r, 200));
    const act = await t.db.execute(
      sql`select query from pg_stat_activity where datname = current_database() and state = 'idle in transaction'`,
    );
    expect(act.rows.some((r) => /pg_try_advisory_xact_lock/.test((r as { query: string }).query))).toBe(true);
    release();
    await running;
    const free = await runSync({ db: t.db, po: po(async () => [], all), now: () => NOW }, { kind: "hourly" });
    expect(free.skipped).toBe(false);
  });

  it("execuções 'em andamento' deixadas por uma função morta são marcadas como erro ao assumir o lock", async () => {
    const all = await seed([1]);
    await t.db.insert(syncRuns).values({ kind: "hourly", status: "running", startedAt: new Date("2026-11-28T10:00:00Z") });
    await runSync({ db: t.db, po: po(async () => [], all), now: () => NOW }, { kind: "hourly" });
    const rows = await t.db.select().from(syncRuns).where(eq(syncRuns.status, "running"));
    expect(rows).toHaveLength(0);
    const stale = (await t.db.select().from(syncRuns)).find((r) => r.status === "error");
    expect(stale?.finishedAt).not.toBeNull();
    expect(JSON.stringify(stale?.errors)).toContain("interrompida");
  });

  it("onlyMissingHistory: só sincroniza locais cuja cobertura começa depois do início da janela", async () => {
    const all = [1, 2, 3];
    await t.db.insert(poCustomers).values(all.map((i) => ({ iCustomer: i, name: `Customer ${i}` })));
    const [c] = await t.db.insert(clients).values({ name: "Cliente" }).returning();
    await t.db.insert(accessLocations).values([
      { clientId: c.id, name: "completo", iCustomer: 1, firstSyncedFrom: new Date("2026-10-01T03:00:00Z") },
      { clientId: c.id, name: "parcial", iCustomer: 2, firstSyncedFrom: new Date("2026-10-28T15:00:00Z") },
      { clientId: c.id, name: "desconhecido", iCustomer: 3, firstSyncedFrom: null },
    ]);
    const seen: number[] = [];
    const win = { from: new Date("2026-10-01T03:00:00Z"), to: NOW };
    const res = await runSync(
      { db: t.db, po: po(async (i) => (seen.push(i), []), all), now: () => NOW },
      { kind: "backfill", window: win, onlyMissingHistory: true },
    );
    expect(seen.sort()).toEqual([2, 3]);
    expect(res.skipped).toBe(false);
  });

  it("depois de carregar o histórico, repetir a ação não busca mais nada", async () => {
    const all = [1];
    await t.db.insert(poCustomers).values({ iCustomer: 1, name: "Customer 1" });
    const [c] = await t.db.insert(clients).values({ name: "Cliente" }).returning();
    await t.db.insert(accessLocations).values({ clientId: c.id, name: "L", iCustomer: 1, firstSyncedFrom: new Date("2026-10-28T15:00:00Z") });
    const win = { from: new Date("2026-10-01T03:00:00Z"), to: NOW };
    const seen: number[] = [];
    const deps = { db: t.db, po: po(async (i) => (seen.push(i), []), all), now: () => NOW };
    await runSync(deps, { kind: "backfill", window: win, onlyMissingHistory: true });
    await runSync(deps, { kind: "backfill", window: win, onlyMissingHistory: true });
    expect(seen).toEqual([1]); // só na primeira vez: a cobertura passou a incluir o início da janela
  });

  it("não marca como interrompida uma execução de CONTAS em andamento (o job de contas usa a sincronização por dentro)", async () => {
    const all = await seed([1]);
    await t.db.insert(syncRuns).values({ kind: "invoices", status: "running", startedAt: new Date("2026-11-28T14:59:00Z") });
    await runSync({ db: t.db, po: po(async () => [], all), now: () => NOW }, { kind: "hourly" });
    const billing = (await t.db.select().from(syncRuns)).find((r) => r.kind === "invoices")!;
    expect(billing.status).toBe("running");
  });
});
