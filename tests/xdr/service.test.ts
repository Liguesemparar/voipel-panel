import { describe, expect, it } from "vitest";
import { accessLocations, clients, poCustomers, syncState, xdrs } from "@/db/schema";
import { listXdrs } from "@/features/xdr/service";
import { periodStartingIn } from "@/lib/time";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const OCT = periodStartingIn(2026, 10, 1);

let seq = 1;
type Kind = "call_out" | "call_in" | "call_internal" | "adjustment" | "credit";
const x = (iCustomer: number, kind: Kind, at: string, amount: string, extra: Partial<typeof xdrs.$inferInsert> = {}) => ({
  iXdr: seq++,
  iCustomer,
  kind,
  connectTime: new Date(at),
  chargedAmount: amount,
  chargedQuantity: 60,
  cli: "2100000001",
  cld: "552100000002",
  accountId: "55000000000490",
  description: "1_BR-21_RJO_OI-Fixed",
  raw: {},
  ...extra,
});

async function seed() {
  await t.db.insert(poCustomers).values([
    { iCustomer: 1, name: "Pre - A - Loja 1" },
    { iCustomer: 2, name: "Pre - A - Loja 2" },
    { iCustomer: 3, name: "Pre - B - Outro" },
  ]);
  const [a, b] = await t.db.insert(clients).values([{ name: "A" }, { name: "B" }]).returning();
  await t.db.insert(accessLocations).values([
    { clientId: a.id, name: "Loja 1", iCustomer: 1, sortOrder: 0 },
    { clientId: a.id, name: "Loja 2", iCustomer: 2, sortOrder: 1 },
    { clientId: b.id, name: "Outro", iCustomer: 3, sortOrder: 0 },
  ]);
  return { a, b };
}

const q = (clientId: string, over: Partial<Parameters<typeof listXdrs>[1]> = {}) =>
  listXdrs(t.db, { clientId, period: OCT, ...over });

describe("listXdrs", () => {
  it("traz só os XDRs dos locais do cliente no período, do mais novo ao mais antigo, com o nome do local", async () => {
    const { a } = await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-10-05T12:00:00Z", "0.30"),
      x(2, "call_out", "2026-10-06T12:00:00Z", "0.07"),
      x(3, "call_out", "2026-10-07T12:00:00Z", "9.99"), // outro cliente
      x(1, "call_out", "2026-09-30T12:00:00Z", "5"), // antes do período
    ]);
    const r = await q(a.id);
    expect(r.total).toBe(2);
    expect(r.rows.map((row) => [row.locationName, row.amount])).toEqual([
      ["Loja 2", "0.070000"],
      ["Loja 1", "0.300000"],
    ]);
  });

  it("fronteira: início inclusivo (00:00 BRT) e fim exclusivo", async () => {
    const { a } = await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-10-01T02:59:59Z", "100"),
      x(1, "call_out", "2026-10-01T03:00:00Z", "1"),
      x(1, "call_out", "2026-11-01T02:59:59Z", "2"),
      x(1, "call_out", "2026-11-01T03:00:00Z", "100"),
    ]);
    const r = await q(a.id);
    expect(r.rows.map((row) => row.amount).sort()).toEqual(["1.000000", "2.000000"]);
  });

  it("por padrão esconde as pernas internas; o filtro de tipo as mostra quando pedido", async () => {
    const { a } = await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-10-05T12:00:00Z", "1"),
      x(1, "call_in", "2026-10-05T12:01:00Z", "0"),
      x(1, "call_internal", "2026-10-05T12:02:00Z", "0"),
      x(1, "adjustment", "2026-10-05T12:03:00Z", "58"),
      x(1, "credit", "2026-10-05T12:04:00Z", "-80"),
    ]);
    expect((await q(a.id)).rows.map((r) => r.kind).sort()).toEqual(["adjustment", "call_in", "call_out", "credit"]);
    expect((await q(a.id, { kinds: ["call_internal"] })).rows.map((r) => r.kind)).toEqual(["call_internal"]);
    expect((await q(a.id, { kinds: ["call_in", "call_out"] })).total).toBe(2);
  });

  it("filtra por local, e um customer de outro cliente nunca vaza", async () => {
    const { a } = await seed();
    await t.db.insert(xdrs).values([x(1, "call_out", "2026-10-05T12:00:00Z", "1"), x(2, "call_out", "2026-10-05T13:00:00Z", "2"), x(3, "call_out", "2026-10-05T14:00:00Z", "3")]);
    expect((await q(a.id, { iCustomer: 2 })).rows.map((r) => r.amount)).toEqual(["2.000000"]);
    expect((await q(a.id, { iCustomer: 3 })).total).toBe(0);
  });

  it("busca por origem, destino, conta ou descrição sem diferenciar maiúsculas; % e _ valem literalmente", async () => {
    const { a } = await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-10-05T12:00:00Z", "1", { cld: "5521999871111", description: "2_BR-24_Outras-Cell" }),
      x(1, "call_out", "2026-10-05T12:01:00Z", "1", { cld: "552133334444", cli: "2155550271", description: "1_BR-21_RJO_OI-Fixed" }),
    ]);
    expect((await q(a.id, { q: "99871" })).total).toBe(1);
    expect((await q(a.id, { q: "outras-cell" })).total).toBe(1);
    expect((await q(a.id, { q: "2155550271" })).total).toBe(1);
    expect((await q(a.id, { q: "55000000000490" })).total).toBe(2);
    expect((await q(a.id, { q: "%" })).total).toBe(0);
    expect((await q(a.id, { q: "_" })).total).toBe(2); // "_" só existe literalmente em "2_BR-24…" e "1_BR-21_…"
  });

  it("pagina e informa o total; página fora do intervalo vem vazia", async () => {
    const { a } = await seed();
    await t.db.insert(xdrs).values(Array.from({ length: 5 }, (_, i) => x(1, "call_out", `2026-10-0${i + 1}T12:00:00Z`, String(i + 1))));
    const p1 = await q(a.id, { page: 1, pageSize: 2 });
    const p3 = await q(a.id, { page: 3, pageSize: 2 });
    const p9 = await q(a.id, { page: 9, pageSize: 2 });
    expect(p1.total).toBe(5);
    expect(p1.rows.map((r) => r.amount)).toEqual(["5.000000", "4.000000"]);
    expect(p3.rows.map((r) => r.amount)).toEqual(["1.000000"]);
    expect(p9.rows).toEqual([]);
    expect(p1.pageSize).toBe(2);
  });

  it("o resumo soma por tipo todo o conjunto do período/local/busca, ignorando o filtro de tipo e a página", async () => {
    const { a } = await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-10-05T12:00:00Z", "0.30"),
      x(1, "call_out", "2026-10-05T13:00:00Z", "0.07"),
      x(2, "call_in", "2026-10-05T14:00:00Z", "0"),
      x(1, "adjustment", "2026-10-05T15:00:00Z", "58"),
      x(1, "credit", "2026-10-05T16:00:00Z", "-80"),
    ]);
    const r = await q(a.id, { kinds: ["call_in"], pageSize: 1 });
    expect(r.rows).toHaveLength(1);
    expect(r.summary.call_out).toEqual({ count: 2, amount: "0.370000" });
    expect(r.summary.call_in).toEqual({ count: 1, amount: "0.000000" });
    expect(r.summary.adjustment).toEqual({ count: 1, amount: "58.000000" });
    expect(r.summary.credit).toEqual({ count: 1, amount: "-80.000000" });
    expect(r.summary.call_internal).toEqual({ count: 0, amount: "0.000000" });
  });

  it("syncedTo é o menor cursor dos locais; null enquanto algum local não foi sincronizado", async () => {
    const { a } = await seed();
    expect((await q(a.id)).syncedTo).toBeNull();
    await t.db.insert(syncState).values([
      { iCustomer: 1, syncedTo: new Date("2026-11-28T15:00:00Z") },
      { iCustomer: 2, syncedTo: new Date("2026-11-28T14:00:00Z") },
    ]);
    expect((await q(a.id)).syncedTo!.toISOString()).toBe("2026-11-28T14:00:00.000Z");
  });

  it("cliente sem locais devolve resultado vazio", async () => {
    const [c] = await t.db.insert(clients).values({ name: "Vazio" }).returning();
    const r = await q(c.id);
    expect(r).toMatchObject({ total: 0, rows: [] });
  });

  describe("cliente pós-pago", () => {
    async function seedPostpaid() {
      await t.db.insert(poCustomers).values({ iCustomer: 9, name: "Pos - FUNDEX" });
      const [c] = await t.db.insert(clients).values({ name: "FUNDEX", billingType: "postpaid" }).returning();
      await t.db.insert(accessLocations).values({ clientId: c.id, name: "Sede", iCustomer: 9 });
      await t.db.insert(xdrs).values([
        x(9, "call_out", "2026-10-05T12:00:00Z", "1"),
        x(9, "adjustment", "2026-10-05T13:00:00Z", "58"),
        x(9, "credit", "2026-10-05T14:00:00Z", "-100"), // recarga de saldo: não faz parte da fatura
      ]);
      return c;
    }

    it("não lista créditos (recargas), nem no padrão nem pedindo o tipo explicitamente", async () => {
      const c = await seedPostpaid();
      const all = await q(c.id);
      expect(all.rows.map((r) => r.kind).sort()).toEqual(["adjustment", "call_out"]);
      const only = await q(c.id, { kinds: ["credit"] });
      expect(only.total).toBe(0);
      expect(only.rows).toEqual([]);
    });

    it("o resumo zera os créditos e informa o tipo do cliente para a tela", async () => {
      const c = await seedPostpaid();
      const r = await q(c.id);
      expect(r.summary.credit).toEqual({ count: 0, amount: "0.000000" });
      expect(r.summary.call_out.count).toBe(1);
      expect(r.billingType).toBe("postpaid");
    });

    it("pré-pago continua vendo os créditos", async () => {
      const { a } = await seed();
      await t.db.insert(xdrs).values([x(1, "credit", "2026-10-05T14:00:00Z", "-80")]);
      const r = await q(a.id);
      expect(r.rows.map((row) => row.kind)).toEqual(["credit"]);
      expect(r.billingType).toBe("prepaid");
    });
  });
});
