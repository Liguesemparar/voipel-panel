import { describe, expect, it } from "vitest";
import { accessLocations, clients, poCustomers } from "@/db/schema";
import { clientBalances } from "@/features/dashboard/balances";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();

type Loc = { i: number; name: string; balance: string | null; syncedAt?: string };
async function seedClient(name: string, opts: { billingType?: "prepaid" | "postpaid"; minBalance?: string | null; active?: boolean }, locs: Loc[]) {
  await t.db.insert(poCustomers).values(
    locs.map((l) => ({ iCustomer: l.i, name: `PO ${l.name}`, balance: l.balance, syncedAt: new Date(l.syncedAt ?? "2026-11-28T18:35:00Z") })),
  );
  const [c] = await t.db
    .insert(clients)
    .values({ name, billingType: opts.billingType ?? "prepaid", minBalance: opts.minBalance ?? null, active: opts.active ?? true })
    .returning();
  await t.db.insert(accessLocations).values(locs.map((l, k) => ({ clientId: c.id, name: l.name, iCustomer: l.i, sortOrder: k })));
  return c;
}

describe("clientBalances", () => {
  it("saldo disponível = −balance do PortaOne; o do cliente é a soma dos locais", async () => {
    await seedClient("FUNDEX", { billingType: "postpaid" }, [
      { i: 1, name: "Sede", balance: "-48.601500" },
      { i: 2, name: "Hangar", balance: "-99.821500" },
    ]);
    const [r] = await clientBalances(t.db);
    expect(r).toMatchObject({ name: "FUNDEX", billingType: "postpaid", total: "148.423000" });
    expect(r.locations.map((l) => [l.name, l.available])).toEqual([
      ["Sede", "48.601500"],
      ["Hangar", "99.821500"],
    ]); // do menor para o maior saldo
    expect(r.lowest).toMatchObject({ name: "Sede", available: "48.601500" });
  });

  it("balance positivo (cliente devendo) vira saldo negativo", async () => {
    await seedClient("Devedor", { minBalance: "10" }, [{ i: 1, name: "L", balance: "25.500000" }]);
    const [r] = await clientBalances(t.db);
    expect(r.locations[0].available).toBe("-25.500000");
    expect(r.status).toBe("low");
  });

  it("alerta: algum local abaixo do saldo mínimo → 'low' com a contagem; igual ao mínimo ainda está ok", async () => {
    await seedClient("Rede", { billingType: "postpaid", minBalance: "40" }, [
      { i: 1, name: "A", balance: "-30" },
      { i: 2, name: "B", balance: "-40" },
      { i: 3, name: "C", balance: "-212.7" },
    ]);
    const [r] = await clientBalances(t.db);
    expect(r.status).toBe("low");
    expect(r.belowCount).toBe(1);
    expect(r.minBalance).toBe("40.00");
  });

  it("todos nos limites → 'ok'; sem saldo mínimo definido → 'unset'", async () => {
    await seedClient("Ok", { minBalance: "20" }, [{ i: 1, name: "A", balance: "-20" }]);
    await seedClient("Sem limite", {}, [{ i: 2, name: "B", balance: "-1" }]);
    const rows = await clientBalances(t.db);
    expect(rows.find((r) => r.name === "Ok")!.status).toBe("ok");
    expect(rows.find((r) => r.name === "Sem limite")!.status).toBe("unset");
  });

  it("ordena os clientes em risco primeiro (mais locais abaixo do mínimo antes) e depois pelo menor saldo", async () => {
    await seedClient("Folgado", { minBalance: "10" }, [{ i: 1, name: "A", balance: "-500" }]);
    await seedClient("Apertado", {}, [{ i: 2, name: "B", balance: "-5" }]);
    await seedClient("Crítico", { minBalance: "50" }, [{ i: 3, name: "C", balance: "-10" }, { i: 4, name: "D", balance: "-20" }]);
    await seedClient("Atenção", { minBalance: "50" }, [{ i: 5, name: "E", balance: "-10" }, { i: 6, name: "F", balance: "-900" }]);
    expect((await clientBalances(t.db)).map((r) => r.name)).toEqual(["Crítico", "Atenção", "Apertado", "Folgado"]);
  });

  it("customer sem saldo conhecido fica fora da soma e não gera alerta por si", async () => {
    await seedClient("Parcial", { minBalance: "10" }, [{ i: 1, name: "A", balance: "-50" }, { i: 2, name: "B", balance: null }]);
    const [r] = await clientBalances(t.db);
    expect(r.total).toBe("50.000000");
    expect(r.locations.find((l) => l.name === "B")!.available).toBeNull();
    expect(r.status).toBe("ok");
  });

  it("ignora clientes inativos e clientes sem locais", async () => {
    await seedClient("Inativo", { active: false }, [{ i: 1, name: "A", balance: "-50" }]);
    await t.db.insert(clients).values({ name: "Sem locais" });
    expect(await clientBalances(t.db)).toEqual([]);
  });

  it("updatedAt é a atualização mais antiga entre os customers do cliente", async () => {
    await seedClient("X", {}, [
      { i: 1, name: "A", balance: "-1", syncedAt: "2026-11-28T18:35:00Z" },
      { i: 2, name: "B", balance: "-1", syncedAt: "2026-11-28T17:00:00Z" },
    ]);
    const [r] = await clientBalances(t.db);
    expect(r.updatedAt!.toISOString()).toBe("2026-11-28T17:00:00.000Z");
  });
});
