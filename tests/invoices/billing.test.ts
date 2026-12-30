import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { accessLocations, clients, invoices, poCustomers, syncRuns } from "@/db/schema";
import { runBilling } from "@/features/invoices/billing";
import type { PoXdr } from "@/lib/portaone/types";
import * as f from "../fixtures/xdrs";
import { setupTestDb } from "../db/helpers";
import { fakePo, memoryStorage } from "./helpers";

const t = setupTestDb();
const READY = new Date("2026-11-01T09:00:00Z"); // 06:00 BRT do dia 1º: fechou outubro

async function seedClient(name: string, iCustomer: number, over: Partial<typeof clients.$inferInsert> = {}, withLocation = true) {
  await t.db.insert(poCustomers).values({ iCustomer, name: `PO ${name}` });
  const [c] = await t.db.insert(clients).values({ name, periodStartDay: 1, dueOffsetDays: 7, ...over }).returning();
  if (withLocation) await t.db.insert(accessLocations).values({ clientId: c.id, name: "Loja", iCustomer });
  return c;
}

const mkDeps = (now: Date, po = fakePo().po, storage = memoryStorage().storage) => ({ db: t.db, po, storage, now: () => now, sleep: async () => {}, busyRetries: 0 });
const oct: PoXdr[] = [{ ...f.outFixed, connect_time: "2026-10-07 15:31:21", charged_amount: 9.5 }];

describe("runBilling", () => {
  it("gera a conta de cada cliente cujo período fechou, como 'cron' e sem usuário", async () => {
    const a = await seedClient("A", 1);
    const b = await seedClient("B", 2);
    const mem = memoryStorage();
    const res = await runBilling(mkDeps(READY, fakePo({ xdrs: oct }).po, mem.storage), {});
    expect(res).toMatchObject({ skipped: false, generated: 2, errors: [] });
    const rows = await t.db.select().from(invoices);
    expect(rows.map((r) => r.clientId).sort()).toEqual([a.id, b.id].sort());
    expect(rows.every((r) => r.trigger === "cron" && r.generatedBy === null && r.revision === 1)).toBe(true);
    expect(mem.files.size).toBe(2);
  });

  it("antes das 06:00 BRT do dia seguinte ao fechamento não gera nada", async () => {
    await seedClient("A", 1);
    const res = await runBilling(mkDeps(new Date("2026-11-01T08:59:00Z")), {});
    expect(res.generated).toBe(0);
    expect(await t.db.select().from(invoices)).toHaveLength(0);
  });

  it("é idempotente: rodar de hora em hora não duplica", async () => {
    await seedClient("A", 1);
    await runBilling(mkDeps(READY), {});
    const second = await runBilling(mkDeps(new Date(READY.getTime() + 3_600_000)), {});
    expect(second.generated).toBe(0);
    expect(await t.db.select().from(invoices)).toHaveLength(1);
  });

  it("respeita o dia de corte de cada cliente: em 26/11 às 06:00 só o cliente com corte no 26 está devido", async () => {
    await seedClient("Dia 1", 1); // outubro fechou há 25 dias: fora da janela automática
    const dia26 = await seedClient("Dia 26", 2, { periodStartDay: 26 });
    const res = await runBilling(mkDeps(new Date("2026-11-26T09:00:00Z")), {});
    expect(res.generated).toBe(1);
    const [row] = await t.db.select().from(invoices);
    expect(row.clientId).toBe(dia26.id);
    expect(row.periodStart.toISOString()).toBe("2026-10-26T03:00:00.000Z");
  });

  it("recupera período recém-fechado perdido (dentro da janela de 10 dias), mas não os antigos", async () => {
    const c = await seedClient("Dia 26", 1, { periodStartDay: 26 });
    // 01/11: o período 26/09–25/10 fechou há 6 dias e ainda não tem conta
    const res = await runBilling(mkDeps(READY), {});
    expect(res.generated).toBe(1);
    const rows = await t.db.select().from(invoices).where(eq(invoices.clientId, c.id));
    expect(rows.map((r) => r.periodStart.toISOString())).toEqual(["2026-09-26T03:00:00.000Z"]);
  });

  it("ignora clientes inativos e clientes sem locais", async () => {
    await seedClient("Inativo", 1, { active: false });
    await seedClient("Sem locais", 2, {}, false);
    const res = await runBilling(mkDeps(READY), {});
    expect(res.generated).toBe(0);
    expect(res.errors).toEqual([]);
  });

  it("falha de um cliente não impede os outros; fica registrada e é refeita na próxima execução", async () => {
    const a = await seedClient("A", 1);
    await seedClient("B", 2);
    let broken = true;
    const { po } = fakePo({
      async getXdrs({ iCustomer }) {
        if (iCustomer === 1 && broken) throw new Error("API instável");
        return oct;
      },
    });
    const first = await runBilling(mkDeps(READY, po), {});
    expect(first.generated).toBe(1);
    expect(first.errors).toHaveLength(1);
    expect(first.errors[0].message).toContain("A");
    expect(first.errors[0].message).toContain("API instável");
    broken = false;
    const second = await runBilling(mkDeps(new Date(READY.getTime() + 3_600_000), po), {});
    expect(second.generated).toBe(1);
    expect((await t.db.select().from(invoices).where(eq(invoices.clientId, a.id))).length).toBe(1);
  });

  it("estourado o orçamento de tempo, não começa novas contas (continua na próxima execução)", async () => {
    await seedClient("A", 1);
    await seedClient("B", 2);
    await seedClient("C", 3);
    let clock = READY.getTime();
    const { po } = fakePo({
      async getXdrs() {
        clock += 100;
        return oct;
      },
    });
    const res = await runBilling({ ...mkDeps(READY, po), now: () => new Date(clock) }, { budgetMs: 150 });
    expect(res.generated).toBeGreaterThan(0);
    expect(res.generated).toBeLessThan(3);
    const [run] = await t.db.select().from(syncRuns).where(eq(syncRuns.kind, "invoices"));
    expect(run.status).toBe("partial");
  });

  it("registra a execução (kind 'invoices') com a contagem de contas geradas", async () => {
    await seedClient("A", 1);
    const res = await runBilling(mkDeps(READY), {});
    const [run] = await t.db.select().from(syncRuns).where(eq(syncRuns.id, res.runId!));
    expect(run).toMatchObject({ kind: "invoices", status: "ok", fetched: 1 });
    expect(run.finishedAt).not.toBeNull();
  });

  it("duas execuções simultâneas: a segunda é ignorada (lock)", async () => {
    await seedClient("A", 1);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { po } = fakePo({
      async getXdrs() {
        await gate;
        return oct;
      },
    });
    const first = runBilling(mkDeps(READY, po), {});
    await new Promise((r) => setTimeout(r, 300));
    const second = await runBilling(mkDeps(READY, po), {});
    expect(second.skipped).toBe(true);
    release();
    expect((await first).generated).toBe(1);
  });
});
