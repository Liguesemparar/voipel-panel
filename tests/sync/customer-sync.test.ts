import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { accessLocations, clients, poCustomers, syncState, xdrs } from "@/db/schema";
import { syncCustomerXdrs, syncPoCustomers } from "@/features/sync/customer-sync";
import type { PortaOneClient } from "@/lib/portaone/client";
import type { PoCustomer, PoXdr } from "@/lib/portaone/types";
import * as f from "../fixtures/xdrs";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const NOW = new Date("2026-11-28T15:00:00Z");

type GetXdrsArgs = { iCustomer: number; from: Date; to: Date };

function fakePo(xs: PoXdr[], opts: { failWith?: Error } = {}) {
  const calls: GetXdrsArgs[] = [];
  const po: PortaOneClient = {
    async getCustomerList() {
      return [{ i_customer: 28518, name: "Pre - COMERCIO - Casa das Chaves", balance: -65.16, companyname: "X" } as PoCustomer];
    },
    async getCustomerInfo() {
      throw new Error("não usado");
    },
    async getXdrs(args) {
      calls.push(args);
      if (opts.failWith) throw opts.failWith;
      return xs;
    },
  };
  return { po, calls };
}

const sample = [f.outFixed, f.didLegIn8, f.voipToVoip, f.manualCharge, f.manualCredit];

describe("syncCustomerXdrs", () => {
  it("insere os XDRs e grava o kind classificado", async () => {
    const { po } = fakePo(sample);
    const res = await syncCustomerXdrs({ db: t.db, po, now: () => NOW }, 28518);
    expect(res).toEqual({ fetched: 5, upserted: 5 });
    const rows = await t.db.select().from(xdrs);
    expect(rows.map((r) => r.kind).sort()).toEqual(["adjustment", "call_in", "call_internal", "call_out", "credit"]);
    const out = rows.find((r) => r.iXdr === f.outFixed.i_xdr)!;
    expect(out.chargedAmount).toBe("0.160000");
    expect(out.connectTime.toISOString()).toBe("2026-10-07T15:31:21.000Z");
  });

  it("rodar duas vezes não duplica linhas", async () => {
    const { po } = fakePo(sample);
    await syncCustomerXdrs({ db: t.db, po, now: () => NOW }, 28518);
    await syncCustomerXdrs({ db: t.db, po, now: () => NOW }, 28518);
    expect(await t.db.select().from(xdrs)).toHaveLength(5);
  });

  it("o mesmo i_xdr com valor diferente atualiza a linha", async () => {
    await syncCustomerXdrs({ db: t.db, po: fakePo(sample).po, now: () => NOW }, 28518);
    const changed = { ...f.outFixed, charged_amount: 0.29 };
    await syncCustomerXdrs({ db: t.db, po: fakePo([changed]).po, now: () => NOW }, 28518);
    const [row] = await t.db.select().from(xdrs).where(eq(xdrs.iXdr, f.outFixed.i_xdr));
    expect(row.chargedAmount).toBe("0.290000");
  });

  it("sem cursor busca desde a segunda-feira da semana do dia 1º do mês anterior; depois usa synced_to − 3h", async () => {
    const first = fakePo(sample);
    await syncCustomerXdrs({ db: t.db, po: first.po, now: () => NOW }, 28518);
    expect(first.calls[0].from.toISOString()).toBe("2026-09-28T03:00:00.000Z");
    expect(first.calls[0].to.toISOString()).toBe(NOW.toISOString());
    const [state] = await t.db.select().from(syncState).where(eq(syncState.iCustomer, 28518));
    expect(state.syncedTo.toISOString()).toBe(NOW.toISOString());

    const later = new Date("2026-11-28T16:00:00Z");
    const second = fakePo([]);
    await syncCustomerXdrs({ db: t.db, po: second.po, now: () => later }, 28518);
    expect(second.calls[0].from.toISOString()).toBe("2026-11-28T12:00:00.000Z");
  });

  it("erro do PortaOne não avança o cursor", async () => {
    const { po } = fakePo([], { failWith: new Error("API fora") });
    await expect(syncCustomerXdrs({ db: t.db, po, now: () => NOW }, 28518)).rejects.toThrow("API fora");
    expect(await t.db.select().from(syncState)).toHaveLength(0);
  });

  it("janela explícita não mexe no cursor", async () => {
    const { po, calls } = fakePo(sample);
    const win = { from: new Date("2026-10-26T03:00:00Z"), to: new Date("2026-11-26T03:00:00Z") };
    await syncCustomerXdrs({ db: t.db, po, now: () => NOW }, 28518, win);
    expect(calls[0]).toMatchObject({ iCustomer: 28518, ...win });
    expect(await t.db.select().from(syncState)).toHaveLength(0);
  });
});

describe("cobertura do histórico (access_locations.first_synced_from)", () => {
  async function linked(firstSyncedFrom: Date | null) {
    await t.db.insert(poCustomers).values({ iCustomer: 28518, name: "Pre - X" });
    const [c] = await t.db.insert(clients).values({ name: "C" }).returning();
    await t.db.insert(accessLocations).values({ clientId: c.id, name: "Loja", iCustomer: 28518, firstSyncedFrom });
  }
  const coverage = async () => (await t.db.select().from(accessLocations))[0].firstSyncedFrom;

  it("uma sincronização com janela anterior à cobertura atual amplia a cobertura", async () => {
    await linked(new Date("2026-10-28T15:00:00Z"));
    const win = { from: new Date("2026-10-01T03:00:00Z"), to: new Date("2026-11-28T15:00:00Z") };
    await syncCustomerXdrs({ db: t.db, po: fakePo([]).po, now: () => NOW }, 28518, win);
    expect((await coverage())!.toISOString()).toBe("2026-10-01T03:00:00.000Z");
  });

  it("janela posterior à cobertura não a encolhe", async () => {
    await linked(new Date("2026-10-01T03:00:00Z"));
    const win = { from: new Date("2026-11-20T03:00:00Z"), to: NOW };
    await syncCustomerXdrs({ db: t.db, po: fakePo([]).po, now: () => NOW }, 28518, win);
    expect((await coverage())!.toISOString()).toBe("2026-10-01T03:00:00.000Z");
  });

  it("sem cobertura registrada, a primeira sincronização bem-sucedida a define", async () => {
    await linked(null);
    await syncCustomerXdrs({ db: t.db, po: fakePo([]).po, now: () => NOW }, 28518);
    expect((await coverage())!.toISOString()).toBe("2026-09-28T03:00:00.000Z");
  });

  it("sincronização que falha não altera a cobertura", async () => {
    await linked(new Date("2026-10-28T15:00:00Z"));
    const win = { from: new Date("2026-10-01T03:00:00Z"), to: NOW };
    await expect(syncCustomerXdrs({ db: t.db, po: fakePo([], { failWith: new Error("fora") }).po, now: () => NOW }, 28518, win)).rejects.toThrow();
    expect((await coverage())!.toISOString()).toBe("2026-10-28T15:00:00.000Z");
  });
});

describe("syncPoCustomers", () => {
  it("faz upsert do espelho de customers", async () => {
    const { po } = fakePo([]);
    expect(await syncPoCustomers({ db: t.db, po })).toBe(1);
    expect(await syncPoCustomers({ db: t.db, po })).toBe(1);
    const rows = await t.db.select().from(poCustomers);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ iCustomer: 28518, balance: "-65.160000" });
  });

  it("não guarda senhas/tokens do customer no campo raw", async () => {
    const po: PortaOneClient = {
      async getCustomerList() {
        return [{ i_customer: 7, name: "X", balance: 0, password: "segredo", self_care_token: "t0k", login: "x" } as PoCustomer];
      },
      async getCustomerInfo() {
        throw new Error("não usado");
      },
      async getXdrs() {
        return [];
      },
    };
    await syncPoCustomers({ db: t.db, po });
    const [row] = await t.db.select().from(poCustomers);
    const raw = row.raw as Record<string, unknown>;
    expect(raw).not.toHaveProperty("password");
    expect(raw).not.toHaveProperty("self_care_token");
    expect(raw).toMatchObject({ i_customer: 7, name: "X", login: "x" });
  });

  it("balance ausente não vira 'NaN' no banco", async () => {
    const po: PortaOneClient = {
      async getCustomerList() {
        return [{ i_customer: 8, name: "Sem saldo" } as unknown as PoCustomer];
      },
      async getCustomerInfo() {
        throw new Error("não usado");
      },
      async getXdrs() {
        return [];
      },
    };
    await syncPoCustomers({ db: t.db, po });
    const [row] = await t.db.select().from(poCustomers);
    expect(row.balance).toBeNull();
  });
});
