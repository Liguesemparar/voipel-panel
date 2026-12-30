import { describe, expect, it } from "vitest";
import { accessLocations, clients, poCustomers, xdrs } from "@/db/schema";
import { buildReportData } from "@/features/reports/build-report";
import { formatBRL } from "@/lib/money";
import { periodStartingIn } from "@/lib/time";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const OCT = periodStartingIn(2026, 10, 1);
const REDE = periodStartingIn(2026, 10, 26);
const NOW = new Date("2026-11-28T15:00:00Z");

let seq = 1;
type Kind = "call_out" | "call_in" | "call_internal" | "adjustment" | "credit" | "other";
function x(iCustomer: number, kind: Kind, at: string, amount: string, extra: Partial<typeof xdrs.$inferInsert> = {}) {
  return {
    iXdr: seq++,
    iCustomer,
    kind,
    connectTime: new Date(at),
    chargedAmount: amount,
    chargedQuantity: 60,
    cli: "2100000001",
    cld: kind === "adjustment" ? "2 LINHAS C/5 CANAIS - 09/2026" : kind === "credit" ? "Crédito manual" : "552100000002",
    accountId: "55000000000490",
    description: kind === "call_in" ? "DID_EXEMPLO_WAP_1" : "1_BR-21_RJO_OI-Fixed",
    raw: {},
    ...extra,
  };
}

async function seedClient(opts: { name?: string; startDay?: number; billingType?: "prepaid" | "postpaid"; locs: { iCustomer: number; name: string; po: string }[] }) {
  await t.db.insert(poCustomers).values(opts.locs.map((l) => ({ iCustomer: l.iCustomer, name: l.po })));
  const [c] = await t.db
    .insert(clients)
    .values({ name: opts.name ?? "Cliente", periodStartDay: opts.startDay ?? 1, dueOffsetDays: 7, billingType: opts.billingType ?? "prepaid" })
    .returning();
  await t.db
    .insert(accessLocations)
    .values(opts.locs.map((l, i) => ({ clientId: c.id, name: l.name, iCustomer: l.iCustomer, sortOrder: i })));
  return c;
}

const build = (clientId: string, period = OCT, balances = new Map<number, string>()) =>
  buildReportData(t.db, { clientId, period, balances, now: () => NOW });

describe("buildReportData", () => {
  it("Casa das Chaves: 30 efetuadas = 9,50 + cobrança 58 = 67,50; crédito −80 não abate", async () => {
    const c = await seedClient({ name: "Casa das Chaves", locs: [{ iCustomer: 28518, name: "Loja", po: "Pre - COMERCIO - Casa das Chaves" }] });
    const outs = Array.from({ length: 30 }, (_, i) => x(28518, "call_out", `2026-10-${String((i % 28) + 2).padStart(2, "0")}T12:00:00Z`, i === 29 ? "0.800000" : "0.300000"));
    await t.db.insert(xdrs).values([
      ...outs,
      x(28518, "adjustment", "2026-10-03T18:49:00Z", "58"),
      x(28518, "credit", "2026-10-03T18:50:00Z", "-80"),
      ...Array.from({ length: 5 }, () => x(28518, "call_in", "2026-10-05T12:00:00Z", "0")),
    ]);
    const r = await build(c.id);
    const loc = r.locations[0];
    expect(loc.outgoing).toHaveLength(30);
    expect(loc.incoming).toHaveLength(5);
    expect(loc.totals).toEqual({ calls: "9.500000", adjustments: "58.000000", subtotal: "67.500000" });
    expect(loc.credits.map((m) => m.amount)).toEqual(["-80.000000"]);
    expect(r.totals).toEqual({ calls: "9.500000", adjustments: "58.000000", total: "67.500000", credits: "-80.000000" });
    expect(r.dueDate).toBeNull(); // pré-pago: os créditos já foram pagos, a conta não tem vencimento
    expect(r.client.name).toBe("Casa das Chaves");
  });

  it("pós-pago tem vencimento (fim do período + dias do cadastro)", async () => {
    const c = await seedClient({ billingType: "postpaid", locs: [{ iCustomer: 20306, name: "Loja", po: "Pos - Loja Modelo" }] });
    expect((await build(c.id)).dueDate).toBe("2026-11-07");
  });

  it("soma antes de arredondar: 3 × 0,5778 = 1,7334 → R$ 1,73 (não 1,74)", async () => {
    const c = await seedClient({ locs: [{ iCustomer: 20305, name: "Fixo", po: "Pre - EQUIPAMENTOS - Fixo Modelo" }] });
    await t.db.insert(xdrs).values([0, 1, 2].map((i) => x(20305, "call_out", `2026-10-0${i + 2}T12:00:00Z`, "0.5778")));
    const r = await build(c.id);
    expect(r.totals.calls).toBe("1.733400");
    expect(formatBRL(r.totals.calls)).toBe("R$ 1,73");
  });

  it("perna interna (call_internal) nunca aparece nem entra nos totais", async () => {
    const c = await seedClient({ locs: [{ iCustomer: 1, name: "L", po: "Pre - X" }] });
    await t.db.insert(xdrs).values([x(1, "call_internal", "2026-10-05T12:00:00Z", "9.99"), x(1, "call_out", "2026-10-05T13:00:00Z", "1")]);
    const r = await build(c.id);
    expect(r.locations[0].outgoing).toHaveLength(1);
    expect(r.locations[0].incoming).toHaveLength(0);
    expect(r.totals.calls).toBe("1.000000");
  });

  it("locais do mesmo cliente ficam em seções separadas, na ordem, cada um com seu subtotal", async () => {
    const c = await seedClient({
      name: "REDE MODELO",
      startDay: 26,
      locs: [
        { iCustomer: 20113, name: "Loja 06", po: "Pos - REDE MODELO - 09 - Loja 06" },
        { iCustomer: 20206, name: "Loja 08", po: "Pos - REDE MODELO - 10 - Loja 08" },
      ],
    });
    await t.db.insert(xdrs).values([
      x(20113, "call_out", "2026-11-01T12:00:00Z", "21.06"),
      x(20206, "call_out", "2026-11-01T12:00:00Z", "246.98"),
    ]);
    const r = await build(c.id, REDE);
    expect(r.locations.map((l) => [l.name, l.totals.calls])).toEqual([
      ["Loja 06", "21.060000"],
      ["Loja 08", "246.980000"],
    ]);
    expect(r.totals.calls).toBe("268.040000");
  });

  it("fronteira do período: 23:30 BRT do último dia entra; 00:00 BRT do dia seguinte não", async () => {
    const c = await seedClient({ name: "REDE", startDay: 26, locs: [{ iCustomer: 15192, name: "Riviera", po: "Pos - REDE MODELO - 01 - Riviera" }] });
    await t.db.insert(xdrs).values([
      x(15192, "call_out", "2026-10-26T02:59:59Z", "100"), // 25/10 23:59:59 BRT → fora
      x(15192, "call_out", "2026-10-26T03:00:00Z", "1"), // 26/10 00:00 BRT → dentro
      x(15192, "call_out", "2026-11-26T02:30:00Z", "2"), // 25/11 23:30 BRT → dentro
      x(15192, "call_out", "2026-11-26T03:00:00Z", "100"), // 26/11 00:00 BRT → fora
    ]);
    const r = await build(c.id, REDE);
    expect(r.locations[0].outgoing.map((o) => o.amount)).toEqual(["1.000000", "2.000000"]);
    expect(r.totals.calls).toBe("3.000000");
  });

  it("cliente só com recebidas: efetuadas vazias e total zero; local sem XDRs também", async () => {
    const c = await seedClient({
      locs: [
        { iCustomer: 25467, name: "Recreio", po: "Pre - AGENCIA - Recreio Sul" },
        { iCustomer: 25468, name: "Vazio", po: "Pre - AGENCIA - Vazio" },
      ],
    });
    await t.db.insert(xdrs).values([x(25467, "call_in", "2026-10-02T12:00:00Z", "0"), x(25467, "call_in", "2026-10-01T12:00:00Z", "0")]);
    const r = await build(c.id);
    expect(r.locations[0].outgoing).toEqual([]);
    expect(r.locations[0].incoming.map((i) => i.connectTime.toISOString())).toEqual(["2026-10-01T12:00:00.000Z", "2026-10-02T12:00:00.000Z"]);
    expect(r.locations[1]).toMatchObject({ outgoing: [], incoming: [], adjustments: [], credits: [] });
    expect(r.totals).toEqual({ calls: "0.000000", adjustments: "0.000000", total: "0.000000", credits: "0.000000" });
  });

  it("saldo: só clientes pré-pagos mostram, igual a −balance, mesmo que o nome do customer diga 'Pos'", async () => {
    const pre = await seedClient({ name: "Pré", billingType: "prepaid", locs: [{ iCustomer: 28816, name: "Orion", po: "Pos - customer com nome enganoso" }] });
    const r = await build(pre.id, OCT, new Map([[28816, "-64.56"]]));
    expect(r.locations[0].balance).toBe("64.560000");
    expect(r.client.billingType).toBe("prepaid");
  });

  it("pós-pago: sem saldo no relatório, mesmo que o nome do customer comece com 'Pre'", async () => {
    const pos = await seedClient({ name: "FUNDEX", billingType: "postpaid", locs: [{ iCustomer: 15165, name: "Sede", po: "Pre - nome enganoso" }] });
    const r = await build(pos.id, OCT, new Map([[15165, "-100"]]));
    expect(r.locations[0].balance).toBeNull();
    expect(r.client.billingType).toBe("postpaid");
  });

  it("pós-pago: créditos (recargas) ficam fora dos dados do relatório; pré-pago mantém", async () => {
    const pos = await seedClient({ name: "Pós", billingType: "postpaid", locs: [{ iCustomer: 1, name: "L", po: "Pos - X" }] });
    const pre = await seedClient({ name: "Pré", billingType: "prepaid", locs: [{ iCustomer: 2, name: "L", po: "Pre - Y" }] });
    await t.db.insert(xdrs).values([
      x(1, "credit", "2026-10-03T18:50:00Z", "-84"),
      x(1, "call_out", "2026-10-04T12:00:00Z", "5"),
      x(2, "credit", "2026-10-03T18:50:00Z", "-84"),
      x(2, "call_out", "2026-10-04T12:00:00Z", "5"),
    ]);
    const rp = await build(pos.id);
    expect(rp.locations[0].credits).toEqual([]);
    expect(rp.totals.credits).toBe("0.000000");
    expect(rp.totals.calls).toBe("5.000000");
    const rr = await build(pre.id);
    expect(rr.locations[0].credits.map((c) => c.amount)).toEqual(["-84.000000"]);
    expect(rr.totals.credits).toBe("-84.000000");
  });

  it("lançamentos de tipo desconhecido com valor ≠ 0 são sinalizados (nunca somem em silêncio)", async () => {
    const c = await seedClient({ locs: [{ iCustomer: 1, name: "L", po: "Pre - X" }] });
    await t.db.insert(xdrs).values([
      x(1, "other", "2026-10-05T12:00:00Z", "12.34"),
      x(1, "other", "2026-10-06T12:00:00Z", "0"),
      x(1, "call_out", "2026-10-05T13:00:00Z", "1"),
    ]);
    const r = await build(c.id);
    expect(r.unclassified).toEqual({ count: 1, total: "12.340000" });
    expect(r.totals.total).toBe("1.000000");
    const ok = await build((await seedClient2()).id);
    expect(ok.unclassified).toEqual({ count: 0, total: "0.000000" });
  });
});

async function seedClient2() {
  return seedClient({ name: "Outro", locs: [{ iCustomer: 2, name: "L2", po: "Pre - Y" }] });
}
