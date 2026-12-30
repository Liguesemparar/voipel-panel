import { describe, expect, it, vi } from "vitest";
import { poCustomers } from "@/db/schema";
import {
  addLocation,
  ConflictError,
  createClient,
  listClients,
  listUnlinkedPoCustomers,
  removeLocation,
  getClientWithLocations,
  updateClient,
} from "@/features/clients/service";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const NOW = new Date("2026-11-28T15:00:00Z");

async function seedPo() {
  await t.db.insert(poCustomers).values([
    { iCustomer: 15192, name: "Pos - REDE MODELO - 01 - Riviera" },
    { iCustomer: 15172, name: "Pos - REDE MODELO - 04 - Centro" },
    { iCustomer: 28518, name: "Pre - COMERCIO - Casa das Chaves" },
  ]);
}

describe("e-mail de cobrança do cliente", () => {
  it("guarda o e-mail em minúsculas e sem espaços", async () => {
    const c = await createClient(t.db, { name: "X", periodStartDay: 1, dueOffsetDays: 7, email: "  Contato@Empresa.COM " });
    expect(c.email).toBe("contato@empresa.com");
  });

  it("é opcional: ausente ou vazio vira null", async () => {
    expect((await createClient(t.db, { name: "A", periodStartDay: 1, dueOffsetDays: 7 })).email).toBeNull();
    expect((await createClient(t.db, { name: "B", periodStartDay: 1, dueOffsetDays: 7, email: "" })).email).toBeNull();
  });

  it("rejeita e-mail inválido", async () => {
    await expect(createClient(t.db, { name: "X", periodStartDay: 1, dueOffsetDays: 7, email: "isso-nao-e-email" })).rejects.toThrow(/email/);
  });

  it("atualiza e limpa o e-mail; a listagem traz o e-mail", async () => {
    const c = await createClient(t.db, { name: "X", periodStartDay: 1, dueOffsetDays: 7, email: "a@b.com" });
    expect((await listClients(t.db))[0].email).toBe("a@b.com");
    const up = await updateClient(t.db, c.id, { name: "X", periodStartDay: 1, dueOffsetDays: 7, email: "" });
    expect(up.email).toBeNull();
  });
});

describe("tipo de cliente (pré/pós) e saldo mínimo", () => {
  it("o padrão é pré-pago e sem saldo mínimo", async () => {
    const c = await createClient(t.db, { name: "X", periodStartDay: 1, dueOffsetDays: 7 });
    expect(c).toMatchObject({ billingType: "prepaid", minBalance: null });
  });

  it("cria pós-pago com saldo mínimo por local", async () => {
    const c = await createClient(t.db, { name: "FUNDEX", periodStartDay: 1, dueOffsetDays: 7, billingType: "postpaid", minBalance: 30 });
    expect(c).toMatchObject({ billingType: "postpaid", minBalance: "30.00" });
  });

  it("atualiza o tipo e permite limpar o saldo mínimo", async () => {
    const c = await createClient(t.db, { name: "X", periodStartDay: 1, dueOffsetDays: 7, minBalance: 50 });
    const up = await updateClient(t.db, c.id, { name: "X", periodStartDay: 1, dueOffsetDays: 7, billingType: "postpaid", minBalance: null });
    expect(up).toMatchObject({ billingType: "postpaid", minBalance: null });
  });

  it.each([
    [{ billingType: "mensal" as never }, /billingType/],
    [{ minBalance: -1 }, /minBalance/],
  ])("rejeita %j", async (over, msg) => {
    await expect(createClient(t.db, { name: "X", periodStartDay: 1, dueOffsetDays: 7, ...over })).rejects.toThrow(msg);
  });

  it("a listagem traz o tipo e o saldo mínimo", async () => {
    await createClient(t.db, { name: "FUNDEX", periodStartDay: 1, dueOffsetDays: 7, billingType: "postpaid", minBalance: 20 });
    expect((await listClients(t.db))[0]).toMatchObject({ name: "FUNDEX", billingType: "postpaid", minBalance: "20.00" });
  });
});

describe("createClient", () => {
  it("cria com período e vencimento", async () => {
    const c = await createClient(t.db, { name: "REDE MODELO", periodStartDay: 26, dueOffsetDays: 7 });
    expect(c).toMatchObject({ name: "REDE MODELO", periodStartDay: 26, dueOffsetDays: 7, active: true });
  });

  it.each([
    [{ name: "X", periodStartDay: 29, dueOffsetDays: 7 }, /periodStartDay/],
    [{ name: "X", periodStartDay: 0, dueOffsetDays: 7 }, /periodStartDay/],
    [{ name: "X", periodStartDay: 1, dueOffsetDays: 31 }, /dueOffsetDays/],
    [{ name: "  ", periodStartDay: 1, dueOffsetDays: 7 }, /name/],
  ])("rejeita entrada inválida %j", async (input, msg) => {
    await expect(createClient(t.db, input)).rejects.toThrow(msg);
  });
});

describe("addLocation", () => {
  it("vincula, grava first_synced_from = segunda-feira da semana do dia 1º do mês anterior e dispara o backfill", async () => {
    await seedPo();
    const c = await createClient(t.db, { name: "REDE MODELO", periodStartDay: 26, dueOffsetDays: 7 });
    const onLinked = vi.fn();
    const loc = await addLocation(t.db, { clientId: c.id, iCustomer: 15192, name: "Riviera" }, { now: () => NOW, onLinked });
    expect(loc.firstSyncedFrom!.toISOString()).toBe("2026-09-28T03:00:00.000Z"); // 01/10/2026 é quinta → segunda 28/09
    expect(onLinked).toHaveBeenCalledWith(15192);
  });

  it("o mesmo customer em dois clientes → ConflictError e sem backfill", async () => {
    await seedPo();
    const a = await createClient(t.db, { name: "A", periodStartDay: 1, dueOffsetDays: 7 });
    const b = await createClient(t.db, { name: "B", periodStartDay: 1, dueOffsetDays: 7 });
    await addLocation(t.db, { clientId: a.id, iCustomer: 15192, name: "Riviera" });
    const onLinked = vi.fn();
    const err = await addLocation(t.db, { clientId: b.id, iCustomer: 15192, name: "Riviera" }, { onLinked }).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.code).toBe("LOCATION_ALREADY_LINKED");
    expect(onLinked).not.toHaveBeenCalled();
  });

  it("customer inexistente no espelho → erro claro", async () => {
    const c = await createClient(t.db, { name: "A", periodStartDay: 1, dueOffsetDays: 7 });
    await expect(addLocation(t.db, { clientId: c.id, iCustomer: 999, name: "?" })).rejects.toThrow(/PO_CUSTOMER_NOT_FOUND/);
  });
});

describe("listUnlinkedPoCustomers", () => {
  it("não devolve já vinculados e filtra por nome sem diferenciar maiúsculas", async () => {
    await seedPo();
    const c = await createClient(t.db, { name: "REDE MODELO", periodStartDay: 26, dueOffsetDays: 7 });
    await addLocation(t.db, { clientId: c.id, iCustomer: 15172, name: "Centro" });
    const all = await listUnlinkedPoCustomers(t.db);
    expect(all.map((r) => r.iCustomer).sort()).toEqual([15192, 28518]);
    const filtered = await listUnlinkedPoCustomers(t.db, "riviera");
    expect(filtered.map((r) => r.iCustomer)).toEqual([15192]);
  });
});

describe("listagem e remoção", () => {
  it("lista clientes com a contagem de locais e remove um local", async () => {
    await seedPo();
    const c = await createClient(t.db, { name: "REDE MODELO", periodStartDay: 26, dueOffsetDays: 7 });
    const l1 = await addLocation(t.db, { clientId: c.id, iCustomer: 15192, name: "Riviera" });
    await addLocation(t.db, { clientId: c.id, iCustomer: 15172, name: "Centro" });
    expect((await listClients(t.db))[0]).toMatchObject({ name: "REDE MODELO", locationCount: 2 });
    const detail = await getClientWithLocations(t.db, c.id);
    expect(detail!.locations.map((l) => l.name)).toEqual(["Riviera", "Centro"]);
    await removeLocation(t.db, l1.id);
    expect((await getClientWithLocations(t.db, c.id))!.locations).toHaveLength(1);
  });
});
