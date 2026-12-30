import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { accessLocations, apiTokens, clients, franchiseSnapshots, poCustomers, xdrs } from "@/db/schema";
import { setupTestDb } from "./helpers";

const t = setupTestDb();

async function seedCustomerAndClients() {
  await t.db.insert(poCustomers).values({ iCustomer: 15192, name: "Pos - REDE MODELO - 01 - Riviera" });
  const [a, b] = await t.db
    .insert(clients)
    .values([{ name: "Cliente A" }, { name: "Cliente B" }])
    .returning();
  return { a, b };
}

describe("esquema", () => {
  it("um customer do PortaOne só pode estar vinculado a um local", async () => {
    const { a, b } = await seedCustomerAndClients();
    await t.db.insert(accessLocations).values({ clientId: a.id, name: "Riviera", iCustomer: 15192 });
    await expect(
      t.db.insert(accessLocations).values({ clientId: b.id, name: "Riviera 2", iCustomer: 15192 }),
    ).rejects.toThrow();
  });

  it("upsert pelo mesmo i_xdr mantém uma linha e atualiza o valor", async () => {
    const row = {
      iXdr: 2920578336,
      iCustomer: 15192,
      kind: "call_out",
      connectTime: new Date("2026-11-26T02:33:06Z"),
      chargedAmount: "0.070000",
      raw: {},
    };
    await t.db.insert(xdrs).values(row);
    await t.db
      .insert(xdrs)
      .values({ ...row, chargedAmount: "0.290000" })
      .onConflictDoUpdate({ target: xdrs.iXdr, set: { chargedAmount: "0.290000" } });
    const rows = await t.db.select().from(xdrs).where(eq(xdrs.iXdr, 2920578336));
    expect(rows).toHaveLength(1);
    expect(rows[0].chargedAmount).toBe("0.290000");
  });

  it("connect_time preserva o instante UTC", async () => {
    await t.db.insert(xdrs).values({
      iXdr: 1,
      iCustomer: 1,
      kind: "call_out",
      connectTime: new Date("2026-10-26T08:48:52Z"),
      chargedAmount: "0",
      raw: {},
    });
    const [r] = await t.db.select().from(xdrs);
    expect(r.connectTime.toISOString()).toBe("2026-10-26T08:48:52.000Z");
  });
});

describe("esquema da API externa", () => {
  it("dois tokens com o mesmo hash são rejeitados", async () => {
    const row = { name: "PBX", prefix: "vp_abcde", tokenHash: "a".repeat(64) };
    await t.db.insert(apiTokens).values(row);
    await expect(t.db.insert(apiTokens).values({ ...row, name: "Outro" })).rejects.toThrow();
  });

  it("snapshot da franquia é uma linha por conta", async () => {
    const row = { account: "linha-a-sip", payload: { used: 1 }, fetchedAt: new Date("2026-12-01T12:00:00Z") };
    await t.db.insert(franchiseSnapshots).values(row);
    await expect(t.db.insert(franchiseSnapshots).values(row)).rejects.toThrow();
    await t.db
      .insert(franchiseSnapshots)
      .values({ ...row, payload: { used: 2 } })
      .onConflictDoUpdate({ target: franchiseSnapshots.account, set: { payload: { used: 2 } } });
    const rows = await t.db.select().from(franchiseSnapshots);
    expect(rows).toHaveLength(1);
    expect(rows[0].payload).toEqual({ used: 2 });
  });
});
