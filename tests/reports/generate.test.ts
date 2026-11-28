import { describe, expect, it } from "vitest";
import { PDFParse } from "pdf-parse";
import { saveReportSettings } from "@/features/settings/report-settings";
import { accessLocations, clients, poCustomers, reports } from "@/db/schema";
import { generateReport, selectablePeriods, SyncBusyError, SyncFailedError } from "@/features/reports/generate";
import type { PortaOneClient } from "@/lib/portaone/client";
import type { PoCustomer, PoXdr } from "@/lib/portaone/types";
import * as f from "../fixtures/xdrs";
import { useTestDb } from "../db/helpers";

const t = useTestDb();
const NOW = new Date("2026-11-28T15:00:00Z");

async function seed() {
  await t.db.insert(poCustomers).values({ iCustomer: 28518, name: "Pre - COMERCIO - Casa das Chaves" });
  const [c] = await t.db.insert(clients).values({ name: "Casa das Chaves", periodStartDay: 1, dueOffsetDays: 7 }).returning();
  await t.db.insert(accessLocations).values({ clientId: c.id, name: "Loja", iCustomer: 28518 });
  return c;
}

function fakePo(over: Partial<PortaOneClient> & { xdrs?: PoXdr[] } = {}) {
  const windows: { from: Date; to: Date }[] = [];
  const po: PortaOneClient = {
    async getCustomerList() {
      return [];
    },
    async getCustomerInfo() {
      return { i_customer: 28518, name: "Pre", balance: -75.84 } as PoCustomer;
    },
    async getXdrs({ from, to }) {
      windows.push({ from, to });
      return over.xdrs ?? [{ ...f.outFixed, connect_time: "2026-10-07 15:31:21", charged_amount: 9.5 }, f.manualCharge];
    },
    ...over,
  };
  return { po, windows };
}

const input = (clientId: string) => ({ clientId, year: 2026, month: 10, userId: "user-1" });

describe("generateReport", () => {
  it("sincroniza o período inteiro, gera o PDF e grava o registro com os totais", async () => {
    const c = await seed();
    const { po, windows } = fakePo();
    const res = await generateReport({ db: t.db, po, now: () => NOW, sleep: async () => {} }, input(c.id));
    expect(res.pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(windows[0].from.toISOString()).toBe("2026-10-01T03:00:00.000Z");
    expect(windows[0].to.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    const rows = await t.db.select().from(reports);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ clientId: c.id, createdBy: "user-1" });
    expect((rows[0].totals as { total: string }).total).toBe("67.500000");
    expect(res.data.locations[0].balance).toBe("75.840000");
  });

  it("usa o cabeçalho e o rodapé salvos nas configurações", async () => {
    const c = await seed();
    await saveReportSettings(t.db, { headerTitle: "Marca Configurada", headerText: "Linha de contato XYZ", footerText: "Rodapé configurado ABC", showLogo: true }, "u1");
    const { po } = fakePo();
    const res = await generateReport({ db: t.db, po, now: () => NOW, sleep: async () => {} }, input(c.id));
    const parser = new PDFParse({ data: new Uint8Array(res.pdf) });
    const text = (await parser.getText()).text;
    await parser.destroy();
    expect(text).toContain("Marca Configurada");
    expect(text).toContain("Linha de contato XYZ");
    expect(text).toContain("Rodapé configurado ABC");
    expect(res.data.branding.footerLines).toEqual(["Rodapé configurado ABC"]);
  });

  it("sem configuração salva usa os padrões da LigueSemParar", async () => {
    const c = await seed();
    const { po } = fakePo();
    const res = await generateReport({ db: t.db, po, now: () => NOW, sleep: async () => {} }, input(c.id));
    expect(res.data.branding.title).toBe("LigueSemParar");
    expect(res.data.branding.showLogo).toBe(true);
  });

  it("período corrente: a janela termina em 'agora', não no fim do período", async () => {
    const c = await seed();
    const { po, windows } = fakePo();
    await generateReport({ db: t.db, po, now: () => NOW, sleep: async () => {} }, { ...input(c.id), month: 11 });
    expect(windows[0].to.toISOString()).toBe(NOW.toISOString());
  });

  it("falha do PortaOne na sincronização → SyncFailedError e nenhum registro", async () => {
    const c = await seed();
    const { po } = fakePo({
      async getXdrs() {
        throw new Error("API fora do ar");
      },
    });
    const err = await generateReport({ db: t.db, po, now: () => NOW, sleep: async () => {} }, input(c.id)).catch((e) => e);
    expect(err).toBeInstanceOf(SyncFailedError);
    expect(err.message).toContain("API fora do ar");
    expect(await t.db.select().from(reports)).toHaveLength(0);
  });

  it("falha ao ler o saldo não impede o relatório (saldo some)", async () => {
    const c = await seed();
    const { po } = fakePo({
      async getCustomerInfo() {
        throw new Error("sem saldo");
      },
    });
    const res = await generateReport({ db: t.db, po, now: () => NOW, sleep: async () => {} }, input(c.id));
    expect(res.data.locations[0].balance).toBeNull();
  });

  it("outra sincronização em andamento: espera e, se persistir, SyncBusyError", async () => {
    const c = await seed();
    const holder = await t.db.$client.connect();
    await holder.query("select pg_advisory_lock(7352001)");
    try {
      const { po } = fakePo();
      await expect(
        generateReport({ db: t.db, po, now: () => NOW, sleep: async () => {}, busyRetries: 2 }, input(c.id)),
      ).rejects.toBeInstanceOf(SyncBusyError);
    } finally {
      await holder.query("select pg_advisory_unlock(7352001)");
      holder.release();
    }
  });
});

describe("selectablePeriods", () => {
  it("dia 26: período corrente (26/11–25/12) e o anterior (26/10–25/11)", () => {
    expect(selectablePeriods(NOW, 26)).toEqual([
      { label: "26/11/2026 a 25/12/2026", year: 2026, month: 11 },
      { label: "26/10/2026 a 25/11/2026", year: 2026, month: 10 },
    ]);
  });

  it("dia 1: novembro e outubro", () => {
    expect(selectablePeriods(NOW, 1).map((p) => p.label)).toEqual([
      "01/11/2026 a 30/11/2026",
      "01/10/2026 a 31/10/2026",
    ]);
  });

  it("antes do dia inicial do mês, o corrente é o período que começou no mês anterior", () => {
    expect(selectablePeriods(new Date("2026-11-10T15:00:00Z"), 26)[0].label).toBe("26/10/2026 a 25/11/2026");
  });

  it("virada de ano", () => {
    expect(selectablePeriods(new Date("2027-01-10T15:00:00Z"), 26).map((p) => [p.year, p.month])).toEqual([
      [2026, 12],
      [2026, 11],
    ]);
  });

  it("aceita uma quantidade maior de períodos (visualização de XDR)", () => {
    expect(selectablePeriods(NOW, 26, 4).map((p) => p.label)).toEqual([
      "26/11/2026 a 25/12/2026",
      "26/10/2026 a 25/11/2026",
      "26/09/2026 a 25/10/2026",
      "26/08/2026 a 25/09/2026",
    ]);
  });
});
