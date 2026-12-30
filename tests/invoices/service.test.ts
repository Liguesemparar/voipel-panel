import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { accessLocations, clients, invoices, poCustomers } from "@/db/schema";
import { InvoiceExistsError, NoLocationsError, PeriodOpenError, SyncBusyError, SyncFailedError } from "@/features/invoices/errors";
import {
  generateInvoice,
  getInvoice,
  listClientInvoices,
  listInvoices,
  missingInvoices,
  pendingInvoices,
} from "@/features/invoices/service";
import { saveReportSettings } from "@/features/settings/report-settings";
import { setupTestDb } from "../db/helpers";
import { fakePo, memoryStorage } from "./helpers";

const t = setupTestDb();
const NOW = new Date("2026-11-28T15:00:00Z");

async function seed(over: Partial<typeof clients.$inferInsert> = {}) {
  await t.db.insert(poCustomers).values({ iCustomer: 28518, name: "Pre - COMERCIO - Casa das Chaves" });
  const [c] = await t.db.insert(clients).values({ name: "Casa das Chaves", periodStartDay: 1, dueOffsetDays: 7, ...over }).returning();
  await t.db.insert(accessLocations).values({ clientId: c.id, name: "Loja", iCustomer: 28518 });
  return c;
}

const deps = (o: { po?: ReturnType<typeof fakePo>["po"]; storage?: ReturnType<typeof memoryStorage>["storage"]; now?: Date } = {}) => ({
  db: t.db,
  po: o.po ?? fakePo().po,
  storage: o.storage ?? memoryStorage().storage,
  now: () => o.now ?? NOW,
  sleep: async () => {},
  busyRetries: 1,
});
const input = (clientId: string, over: Record<string, unknown> = {}) => ({ clientId, year: 2026, month: 10, trigger: "manual" as const, userId: "u1", ...over });

describe("generateInvoice", () => {
  it("pós-pago grava o vencimento (fim do período + dias do cadastro)", async () => {
    const c = await seed({ billingType: "postpaid" });
    const inv = await generateInvoice(deps(), input(c.id));
    expect(inv.dueDate).toBe("2026-11-07");
  });

  it("sincroniza o período, gera o PDF, arquiva e registra a conta (versão 1)", async () => {
    const c = await seed();
    const mem = memoryStorage();
    const { po, windows } = fakePo();
    const inv = await generateInvoice(deps({ po, storage: mem.storage }), input(c.id));
    expect(inv).toMatchObject({ clientId: c.id, revision: 1, trigger: "manual", generatedBy: "u1", dueDate: null });
    expect(inv.periodStart.toISOString()).toBe("2026-10-01T03:00:00.000Z");
    expect(inv.periodEnd.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect((inv.totals as { total: string }).total).toBe("67.500000");
    expect(inv.storageKey).toBe(`invoices/${c.id}/2026-10-01_r1.pdf`);
    const file = mem.files.get(inv.storageKey)!;
    expect(file.subarray(0, 4).toString()).toBe("%PDF");
    expect(inv.sizeBytes).toBe(file.length);
    expect(windows[0].from.toISOString()).toBe("2026-10-01T03:00:00.000Z"); // período inteiro
  });

  it("não deixa gerar de novo sem pedir nova versão (nada duplicado, nada gravado)", async () => {
    const c = await seed();
    const mem = memoryStorage();
    await generateInvoice(deps({ storage: mem.storage }), input(c.id));
    await expect(generateInvoice(deps({ storage: mem.storage }), input(c.id))).rejects.toBeInstanceOf(InvoiceExistsError);
    expect(await t.db.select().from(invoices)).toHaveLength(1);
    expect(mem.files.size).toBe(1);
  });

  it("regenerar cria a versão 2 e preserva o PDF da versão 1", async () => {
    const c = await seed();
    const mem = memoryStorage();
    const v1 = await generateInvoice(deps({ storage: mem.storage }), input(c.id));
    const v2 = await generateInvoice(deps({ storage: mem.storage }), input(c.id, { regenerate: true }));
    expect(v2.revision).toBe(2);
    expect(v2.storageKey).toBe(`invoices/${c.id}/2026-10-01_r2.pdf`);
    expect(mem.files.has(v1.storageKey)).toBe(true);
    expect(mem.files.has(v2.storageKey)).toBe(true);
    expect(await t.db.select().from(invoices)).toHaveLength(2);
  });

  it("regerar marca como 'ignorada' as versões anteriores ainda pendentes (substituídas), mas não mexe nas já enviadas", async () => {
    const c = await seed();
    const mem = memoryStorage();
    const v1 = await generateInvoice(deps({ storage: mem.storage }), input(c.id));
    const v2 = await generateInvoice(deps({ storage: mem.storage }), input(c.id, { regenerate: true }));
    await t.db.update(invoices).set({ sendStatus: "sent" }).where(eq(invoices.id, v2.id));
    const v3 = await generateInvoice(deps({ storage: mem.storage }), input(c.id, { regenerate: true }));
    const status = async (id: string) => (await t.db.select().from(invoices).where(eq(invoices.id, id)))[0].sendStatus;
    expect(await status(v1.id)).toBe("ignored");
    expect(await status(v2.id)).toBe("sent");
    expect(await status(v3.id)).toBe("pending");
  });

  it("período ainda aberto → PeriodOpenError (conta é só de período fechado)", async () => {
    const c = await seed();
    await expect(generateInvoice(deps(), input(c.id, { month: 11 }))).rejects.toBeInstanceOf(PeriodOpenError);
    expect(await t.db.select().from(invoices)).toHaveLength(0);
  });

  it("falha do PortaOne na sincronização → SyncFailedError, sem registro e sem arquivo", async () => {
    const c = await seed();
    const mem = memoryStorage();
    const { po } = fakePo({
      async getXdrs() {
        throw new Error("API fora do ar");
      },
    });
    const err = await generateInvoice(deps({ po, storage: mem.storage }), input(c.id)).catch((e) => e);
    expect(err).toBeInstanceOf(SyncFailedError);
    expect(err.message).toContain("API fora do ar");
    expect(await t.db.select().from(invoices)).toHaveLength(0);
    expect(mem.files.size).toBe(0);
  });

  it("cliente sem locais → NoLocationsError", async () => {
    const [c] = await t.db.insert(clients).values({ name: "Vazio" }).returning();
    await expect(generateInvoice(deps(), input(c.id))).rejects.toBeInstanceOf(NoLocationsError);
  });

  it("se o storage falhar não deixa registro órfão", async () => {
    const c = await seed();
    const storage = {
      async put() {
        throw new Error("disco cheio");
      },
      async get() {
        return null;
      },
    };
    await expect(generateInvoice(deps({ storage }), input(c.id))).rejects.toThrow("disco cheio");
    expect(await t.db.select().from(invoices)).toHaveLength(0);
  });

  it("outra sincronização em andamento por mais tempo que as tentativas → SyncBusyError", async () => {
    const c = await seed();
    const holder = await t.db.$client.connect();
    await holder.query("begin");
    await holder.query("select pg_advisory_xact_lock(7352001)");
    try {
      await expect(generateInvoice(deps(), input(c.id))).rejects.toBeInstanceOf(SyncBusyError);
    } finally {
      await holder.query("rollback");
      holder.release();
    }
  });

  it("origem automática: sem usuário, trigger 'cron'", async () => {
    const c = await seed();
    const inv = await generateInvoice(deps(), input(c.id, { trigger: "cron", userId: null }));
    expect(inv).toMatchObject({ trigger: "cron", generatedBy: null });
  });

  it("usa o cabeçalho e o rodapé salvos nas configurações (o PDF arquivado reflete a configuração da época)", async () => {
    const c = await seed();
    await saveReportSettings(t.db, { headerTitle: "Marca XYZ", headerText: "", footerText: "", showLogo: false }, "u1");
    const mem = memoryStorage();
    const inv = await generateInvoice(deps({ storage: mem.storage }), input(c.id));
    expect(mem.files.get(inv.storageKey)!.length).toBeGreaterThan(500);
  });
});

describe("consultas", () => {
  it("listClientInvoices: período mais novo primeiro e, no mesmo período, versão mais nova primeiro", async () => {
    const c = await seed();
    const d = deps();
    await generateInvoice(d, input(c.id, { month: 9 }));
    await generateInvoice(d, input(c.id, { month: 10 }));
    await generateInvoice(d, input(c.id, { month: 10, regenerate: true }));
    const rows = await listClientInvoices(t.db, c.id);
    expect(rows.map((r) => [r.periodStart.toISOString().slice(0, 7), r.revision])).toEqual([
      ["2026-10", 2],
      ["2026-10", 1],
      ["2026-09", 1],
    ]);
  });

  it("listInvoices traz o nome do cliente e vem da mais recente; getInvoice devolve uma conta ou null", async () => {
    const c = await seed();
    const inv = await generateInvoice(deps(), input(c.id));
    const [row] = await listInvoices(t.db, { limit: 10 });
    expect(row).toMatchObject({ id: inv.id, clientName: "Casa das Chaves" });
    expect((await getInvoice(t.db, inv.id))!.id).toBe(inv.id);
    expect(await getInvoice(t.db, "00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("missingInvoices: períodos fechados sem conta (os já gerados somem da lista)", async () => {
    const c = await seed();
    await generateInvoice(deps(), input(c.id, { month: 10 }));
    const missing = await missingInvoices(t.db, c.id, NOW, 3);
    expect(missing.map((m) => m.label)).toEqual(["01/09/2026 a 30/09/2026", "01/08/2026 a 31/08/2026"]);
    expect(await t.db.select().from(invoices).where(and(eq(invoices.clientId, c.id)))).toHaveLength(1);
  });

  it("pendingInvoices: períodos fechados (dos 2 últimos) sem conta, de clientes ativos com locais; marca os que o cron fará sozinho", async () => {
    const c = await seed();
    await t.db.insert(clients).values({ name: "Sem locais" });
    await t.db.insert(poCustomers).values({ iCustomer: 7, name: "PO Z" });
    const [inativo] = await t.db.insert(clients).values({ name: "Inativo", active: false }).returning();
    await t.db.insert(accessLocations).values({ clientId: inativo.id, name: "L", iCustomer: 7 });

    // 02/11 12:00 BRT: outubro fechou há 1 dia (janela automática); setembro, há 32 dias (só manual)
    const rows = await pendingInvoices(t.db, new Date("2026-11-02T15:00:00Z"));
    expect(rows.map((r) => [r.clientName, r.label, r.auto])).toEqual([
      ["Casa das Chaves", "01/10/2026 a 31/10/2026", true],
      ["Casa das Chaves", "01/09/2026 a 30/09/2026", false],
    ]);
    // gerada a de outubro, sobra só a antiga
    await generateInvoice(deps({ now: new Date("2026-11-02T15:00:00Z") }), input(c.id, { trigger: "cron", userId: null }));
    expect((await pendingInvoices(t.db, new Date("2026-11-02T15:00:00Z"))).map((r) => r.label)).toEqual(["01/09/2026 a 30/09/2026"]);
  });
});
