import { describe, expect, it } from "vitest";
import { accessLocations, clients, poCustomers } from "@/db/schema";
import { historyCoverage } from "@/features/sync/history";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();

describe("historyCoverage", () => {
  it("conta locais vinculados e quantos ainda não têm o histórico desde a data pedida", async () => {
    await t.db.insert(poCustomers).values([1, 2, 3, 4].map((i) => ({ iCustomer: i, name: `C${i}` })));
    const [c] = await t.db.insert(clients).values({ name: "X" }).returning();
    await t.db.insert(accessLocations).values([
      { clientId: c.id, name: "completo", iCustomer: 1, firstSyncedFrom: new Date("2026-10-01T03:00:00Z") },
      { clientId: c.id, name: "antes do início", iCustomer: 2, firstSyncedFrom: new Date("2026-09-15T03:00:00Z") },
      { clientId: c.id, name: "parcial", iCustomer: 3, firstSyncedFrom: new Date("2026-10-28T15:00:00Z") },
      { clientId: c.id, name: "desconhecido", iCustomer: 4, firstSyncedFrom: null },
    ]);
    expect(await historyCoverage(t.db, new Date("2026-10-01T03:00:00Z"))).toEqual({ total: 4, missing: 2 });
  });

  it("sem locais vinculados: zero e zero", async () => {
    expect(await historyCoverage(t.db, new Date("2026-10-01T03:00:00Z"))).toEqual({ total: 0, missing: 0 });
  });
});
