import { describe, expect, it } from "vitest";
import { createSnapshotStore, type SnapshotLine } from "@/features/franchise/snapshots";
import type { FranchiseUsage } from "@/features/franchise/usage";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();

const usage = (used: number): FranchiseUsage => ({
  used,
  limit: 630,
  remaining: 630 - used,
  ratio: used / 630,
  level: "ok",
  unit: "minute",
  periodEnd: new Date("2026-11-30T23:00:00Z"),
  blocksWhenExhausted: true,
});
const line = (account: string, used: number, at: string): SnapshotLine => ({ account, usage: usage(used), fetchedAt: new Date(at) });

describe("createSnapshotStore", () => {
  it("salva e relê: periodEnd volta como Date e os números ficam iguais", async () => {
    const store = createSnapshotStore(t.db);
    await store.save([line("linha-a-sip", 153.1, "2026-12-01T12:00:00Z")]);
    const got = (await store.load(["linha-a-sip"])).get("linha-a-sip");
    expect(got?.fetchedAt.toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(got?.usage).toEqual(usage(153.1));
    expect(got?.usage.periodEnd).toBeInstanceOf(Date);
  });

  it("guarda periodEnd nulo", async () => {
    const store = createSnapshotStore(t.db);
    await store.save([{ ...line("linha-a-sip", 1, "2026-12-01T12:00:00Z"), usage: { ...usage(1), periodEnd: null } }]);
    expect((await store.load(["linha-a-sip"])).get("linha-a-sip")?.usage.periodEnd).toBeNull();
  });

  it("uma leitura mais nova substitui a antiga", async () => {
    const store = createSnapshotStore(t.db);
    await store.save([line("linha-a-sip", 10, "2026-12-01T12:00:00Z")]);
    await store.save([line("linha-a-sip", 20, "2026-12-01T12:05:00Z")]);
    const got = (await store.load(["linha-a-sip"])).get("linha-a-sip");
    expect(got?.usage.used).toBe(20);
    expect(got?.fetchedAt.toISOString()).toBe("2026-12-01T12:05:00.000Z");
  });

  it("uma leitura mais antiga não substitui a mais nova", async () => {
    const store = createSnapshotStore(t.db);
    await store.save([line("linha-a-sip", 20, "2026-12-01T12:05:00Z")]);
    await store.save([line("linha-a-sip", 10, "2026-12-01T12:00:00Z")]);
    const got = (await store.load(["linha-a-sip"])).get("linha-a-sip");
    expect(got?.usage.used).toBe(20);
  });

  it("load devolve só as contas pedidas", async () => {
    const store = createSnapshotStore(t.db);
    await store.save([line("linha-a-sip", 1, "2026-12-01T12:00:00Z"), line("linha-b-sip", 2, "2026-12-01T12:00:00Z")]);
    expect([...(await store.load(["linha-b-sip", "linha-x-sip"])).keys()]).toEqual(["linha-b-sip"]);
  });

  it("listas vazias não fazem nada", async () => {
    const store = createSnapshotStore(t.db);
    await store.save([]);
    expect((await store.load([])).size).toBe(0);
  });
});
