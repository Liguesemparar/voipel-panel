import { describe, expect, it, vi } from "vitest";
import { createExternalFranchise, FRANCHISE_API_TTL_SECONDS, type FranchiseApiBody } from "@/features/franchise/external";
import type { AccountUsage, FranchiseResult } from "@/features/franchise/service";
import type { SnapshotLine, SnapshotStore } from "@/features/franchise/snapshots";
import { levelFor, type FranchiseUsage } from "@/features/franchise/usage";
import type { JsonCache } from "@/lib/json-cache";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const ACCOUNTS = ["linha-a-sip", "linha-b-sip", "linha-c-sip"];

const usage = (used: number, limit = 630): FranchiseUsage => ({
  used,
  limit,
  remaining: Math.max(limit - used, 0),
  ratio: used / limit,
  level: levelFor(used / limit),
  unit: "minute",
  periodEnd: new Date("2026-11-30T23:00:00Z"),
  blocksWhenExhausted: true,
});
const ok = (account: string, used: number, limit?: number): AccountUsage => ({ account, status: "ok", usage: usage(used, limit) });
const ready = (accounts: AccountUsage[], ageMs = 0, stale = false): Extract<FranchiseResult, { state: "ready" }> => ({
  state: "ready",
  accounts,
  fetchedAt: new Date(NOW - ageMs),
  stale,
});

function fakeSnapshots(initial: SnapshotLine[] = [], over: Partial<SnapshotStore> = {}) {
  const map = new Map(initial.map((l) => [l.account, l]));
  const saved: SnapshotLine[][] = [];
  const loadCalls: string[][] = [];
  const store: SnapshotStore = {
    async load(accounts) {
      loadCalls.push(accounts);
      return new Map([...map].filter(([k]) => accounts.includes(k)));
    },
    async save(lines) {
      saved.push(lines);
      for (const l of lines) map.set(l.account, l);
    },
    ...over,
  };
  return { store, saved, loadCalls };
}

function fakeCache(initial?: FranchiseApiBody) {
  const sets: { key: string; value: unknown; ttl: number }[] = [];
  const store = new Map<string, unknown>(initial ? [["franchise:v1", initial]] : []);
  const gets: string[] = [];
  const cache: JsonCache = {
    async get<T>(key: string) {
      gets.push(key);
      return (store.get(key) ?? null) as T | null;
    },
    async set(key, value, ttl) {
      sets.push({ key, value, ttl });
      store.set(key, value);
    },
  };
  return { cache, sets, gets, store };
}

function setup(o: { live?: FranchiseResult | (() => Promise<FranchiseResult>); snaps?: SnapshotLine[]; cache?: ReturnType<typeof fakeCache> | null; snapOver?: Partial<SnapshotStore>; credentialScope?: string } = {}) {
  const liveOpt = o.live;
  const allLive = ready([ok("linha-a-sip", 153.1), ok("linha-b-sip", 0, 420), ok("linha-c-sip", 600)]);
  const live = vi.fn<(maxAgeMs: number) => Promise<FranchiseResult>>(typeof liveOpt === "function" ? liveOpt : async () => liveOpt ?? allLive);
  const snaps = fakeSnapshots(o.snaps, o.snapOver);
  const cache = o.cache === null ? undefined : (o.cache ?? fakeCache());
  const ext = createExternalFranchise({ accounts: ACCOUNTS, live, snapshots: snaps.store, cache: cache?.cache, now: () => NOW, credentialScope: o.credentialScope });
  return { ext, live, snaps, cache };
}

const snap = (account: string, used: number, at: string): SnapshotLine => ({
  account,
  usage: { ...usage(used), periodEnd: new Date("2026-12-31T23:00:00Z") }, // período ainda vigente em NOW
  fetchedAt: new Date(at),
});

describe("createExternalFranchise", () => {
  it("TTL do cache da API é de 30 segundos", () => {
    expect(FRANCHISE_API_TTL_SECONDS).toBe(30);
  });

  it("cache hit devolve o corpo sem chamar o portal nem o banco", async () => {
    const body: FranchiseApiBody = { external: true, fetched_at: "2026-12-01T11:59:50.000Z", accounts: [] };
    const { ext, live, snaps } = setup({ cache: fakeCache(body) });
    expect(await ext.get()).toEqual(body);
    expect(live).not.toHaveBeenCalled();
    expect(snaps.loadCalls).toHaveLength(0);
    expect(snaps.saved).toHaveLength(0);
  });

  it("tudo ao vivo: corpo completo, snapshots gravados e cache com o TTL restante", async () => {
    const c = fakeCache();
    const { ext, live, snaps } = setup({ live: ready([ok("linha-a-sip", 153.1), ok("linha-b-sip", 0, 420), ok("linha-c-sip", 600)], 10_000), cache: c });
    const body = await ext.get();

    expect(live).toHaveBeenCalledWith(30_000);
    expect(body).toEqual({
      external: true,
      fetched_at: "2026-12-01T11:59:50.000Z",
      accounts: [
        {
          account: "linha-a-sip",
          status: "ok",
          external: true,
          fetched_at: "2026-12-01T11:59:50.000Z",
          unit: "minute",
          used: 153.1,
          limit: 630,
          remaining: 476.9,
          percent: 24.3,
          level: "ok",
          exhausted: false,
          blocks_when_exhausted: true,
          period_end: "2026-11-30T23:00:00.000Z",
        },
        expect.objectContaining({ account: "linha-b-sip", used: 0, limit: 420, percent: 0, level: "ok" }),
        expect.objectContaining({ account: "linha-c-sip", used: 600, percent: 95.2, level: "critical", exhausted: false }),
      ],
    });
    expect(snaps.saved).toHaveLength(1);
    expect(snaps.saved[0].map((l) => l.account)).toEqual(ACCOUNTS);
    expect(snaps.saved[0][0].fetchedAt.toISOString()).toBe("2026-12-01T11:59:50.000Z");
    expect(c.sets).toEqual([{ key: "franchise:v1", value: body, ttl: 20 }]); // 30 s − 10 s de idade
  });

  it("franquia esgotada → exhausted true", async () => {
    const { ext } = setup({ live: ready([ok("linha-a-sip", 630), ok("linha-b-sip", 700), ok("linha-c-sip", 1)]) });
    const body = await ext.get();
    expect(body?.accounts[0]).toMatchObject({ level: "exhausted", exhausted: true, remaining: 0, percent: 100 });
    expect(body?.accounts[1]).toMatchObject({ exhausted: true, percent: 111.1 });
    expect(body?.accounts[2]).toMatchObject({ exhausted: false });
  });

  it("uma linha com erro e snapshot: só ela vira external false, com a data do snapshot; o topo reflete isso", async () => {
    const { ext, snaps } = setup({
      live: ready([ok("linha-a-sip", 10), { account: "linha-b-sip", status: "error", message: "timeout" }, ok("linha-c-sip", 30)]),
      snaps: [snap("linha-b-sip", 77, "2026-12-01T11:00:00Z")],
    });
    const body = await ext.get();
    expect(body?.accounts.map((a) => a.external)).toEqual([true, false, true]);
    expect(body?.accounts[1]).toMatchObject({ account: "linha-b-sip", status: "ok", used: 77, fetched_at: "2026-12-01T11:00:00.000Z" });
    expect(body?.external).toBe(false);
    expect(body?.fetched_at).toBe("2026-12-01T11:00:00.000Z"); // a leitura mais antiga
    expect(snaps.saved[0].map((l) => l.account)).toEqual(["linha-a-sip", "linha-c-sip"]); // só o que veio ao vivo
    expect(snaps.loadCalls).toEqual([["linha-b-sip"]]); // só busca no banco o que precisa
  });

  it("linha com erro e sem snapshot → unavailable, sem números", async () => {
    const { ext } = setup({
      live: ready([ok("linha-a-sip", 10), { account: "linha-b-sip", status: "error", message: "x" }, ok("linha-c-sip", 30)]),
    });
    const body = await ext.get();
    expect(body?.accounts[1]).toEqual({ account: "linha-b-sip", status: "unavailable", external: false, fetched_at: null });
    expect(body?.external).toBe(false);
  });

  it("portal indisponível: todas as linhas saem dos snapshots; a que não tem snapshot fica unavailable", async () => {
    const { ext, snaps } = setup({
      live: { state: "unavailable", kind: "network", message: "fetch failed" },
      snaps: [snap("linha-a-sip", 11, "2026-12-01T10:00:00Z"), snap("linha-c-sip", 33, "2026-12-01T10:30:00Z")],
    });
    const body = await ext.get();
    expect(body?.accounts.map((a) => [a.status, a.external])).toEqual([["ok", false], ["unavailable", false], ["ok", false]]);
    expect(body?.accounts[0]).toMatchObject({ used: 11, fetched_at: "2026-12-01T10:00:00.000Z" });
    expect(body?.fetched_at).toBe("2026-12-01T10:00:00.000Z");
    expect(snaps.saved).toHaveLength(0);
  });

  it("resultado stale (valores antigos em memória) é ignorado: vale o snapshot", async () => {
    const { ext } = setup({
      live: ready([ok("linha-a-sip", 999), ok("linha-b-sip", 999), ok("linha-c-sip", 999)], 0, true),
      snaps: [snap("linha-a-sip", 11, "2026-12-01T10:00:00Z")],
    });
    const body = await ext.get();
    expect(body?.accounts[0]).toMatchObject({ used: 11, external: false });
    expect(body?.accounts[1]).toMatchObject({ status: "unavailable" });
  });

  it("nada disponível → null e nada é gravado no cache", async () => {
    const c = fakeCache();
    const { ext } = setup({ live: { state: "unavailable", kind: "auth", message: "x" }, cache: c });
    expect(await ext.get()).toBeNull();
    expect(c.sets.some((x) => x.key === "franchise:v1")).toBe(false);
  });

  it("corpo com linhas de fallback também é cacheado, com o TTL cheio (protege um portal fora do ar)", async () => {
    const c = fakeCache();
    const { ext } = setup({ live: { state: "unavailable", kind: "network", message: "x" }, snaps: [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")], cache: c });
    await ext.get();
    expect(c.sets).toHaveLength(1);
    expect(c.sets[0].ttl).toBe(30);
  });

  it("no-franchise e not-found aparecem com o status e external true", async () => {
    const { ext } = setup({
      live: ready([{ account: "linha-a-sip", status: "no-franchise" }, { account: "linha-b-sip", status: "not-found" }, ok("linha-c-sip", 1)]),
    });
    const body = await ext.get();
    expect(body?.accounts[0]).toEqual({ account: "linha-a-sip", status: "no-franchise", external: true, fetched_at: "2026-12-01T12:00:00.000Z" });
    expect(body?.accounts[1]).toMatchObject({ status: "not-found", external: true });
    expect(body?.external).toBe(true);
  });

  it("duas leituras simultâneas num miss fazem uma única consulta ao portal", async () => {
    let release!: (r: FranchiseResult) => void;
    const gate = new Promise<FranchiseResult>((r) => (release = r));
    const { ext, live } = setup({ live: () => gate });
    const both = Promise.all([ext.get(), ext.get()]);
    release(ready([ok("linha-a-sip", 1), ok("linha-b-sip", 2), ok("linha-c-sip", 3)]));
    const [a, b] = await both;
    expect(live).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it("funciona sem cache configurado", async () => {
    const { ext } = setup({ cache: null });
    expect((await ext.get())?.accounts).toHaveLength(3);
  });

  it("falha ao salvar snapshots não derruba a resposta", async () => {
    const { ext } = setup({ snapOver: { save: async () => Promise.reject(new Error("db down")) } });
    expect((await ext.get())?.external).toBe(true);
  });

  it("falha ao ler snapshots é tratada como 'sem snapshot'", async () => {
    const { ext } = setup({
      live: { state: "unavailable", kind: "network", message: "x" },
      snapOver: { load: async () => Promise.reject(new Error("db down")) },
    });
    expect(await ext.get()).toBeNull();
  });

  it("se o portal lançar (não deveria), cai para os snapshots", async () => {
    const { ext } = setup({ live: () => Promise.reject(new Error("boom")), snaps: [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")] });
    expect((await ext.get())?.accounts[0]).toMatchObject({ status: "ok", external: false });
  });
});

describe("pausa após login recusado, compartilhada entre instâncias", () => {
  const AUTH_DOWN: FranchiseResult = { state: "unavailable", kind: "auth", message: "The login or password is incorrect." };
  const live3 = ready([ok("linha-a-sip", 1), ok("linha-b-sip", 2), ok("linha-c-sip", 3)]);

  it("login recusado grava no cache compartilhado uma pausa de 10 minutos", async () => {
    const c = fakeCache();
    const { ext } = setup({ live: AUTH_DOWN, snaps: [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")], cache: c });
    await ext.get();
    expect(c.sets.find((x) => x.key === "franchise:auth-paused")).toMatchObject({ value: true, ttl: 600 });
  });

  it("outra instância, vendo a pausa, não consulta o portal e serve os snapshots", async () => {
    const c = fakeCache();
    const snaps = [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")];
    await setup({ live: AUTH_DOWN, snaps, cache: c }).ext.get();
    c.store.delete("franchise:v1"); // o corpo em cache (30 s) venceu; a pausa (10 min) segue valendo

    const b = setup({ live: live3, snaps, cache: c });
    const body = await b.ext.get();
    expect(b.live).not.toHaveBeenCalled();
    expect(body?.accounts[0]).toMatchObject({ status: "ok", external: false, used: 5 });
  });

  it("sem a marca de pausa, a instância consulta o portal normalmente", async () => {
    const c = fakeCache();
    const snaps = [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")];
    await setup({ live: AUTH_DOWN, snaps, cache: c }).ext.get();
    c.store.delete("franchise:v1");
    c.store.delete("franchise:auth-paused");

    const b = setup({ live: live3, snaps, cache: c });
    expect((await b.ext.get())?.external).toBe(true);
    expect(b.live).toHaveBeenCalledTimes(1);
  });

  it("falha de credencial com leitura antiga em memória (resultado stale) também grava a pausa", async () => {
    const c = fakeCache();
    const stale: FranchiseResult = { ...ready([ok("linha-a-sip", 9)], 0, true), refreshError: "x", refreshKind: "auth" };
    await setup({ live: stale, snaps: [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")], cache: c }).ext.get();
    expect(c.sets.some((x) => x.key === "franchise:auth-paused")).toBe(true);
  });

  it("a pausa é por credencial: trocar a senha (novo escopo) libera na hora, sem esperar os 10 minutos", async () => {
    const c = fakeCache();
    const snaps = [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")];
    await setup({ live: AUTH_DOWN, snaps, cache: c, credentialScope: "senhas-antigas" }).ext.get();
    expect(c.sets.some((x) => x.key === "franchise:auth-paused:senhas-antigas")).toBe(true);
    c.store.delete("franchise:v1");

    const novo = setup({ live: live3, snaps, cache: c, credentialScope: "senhas-novas" });
    expect((await novo.ext.get())?.external).toBe(true);
    expect(novo.live).toHaveBeenCalledTimes(1);

    // com as mesmas senhas, a pausa continua valendo
    c.store.delete("franchise:v1");
    const igual = setup({ live: live3, snaps, cache: c, credentialScope: "senhas-antigas" });
    await igual.ext.get();
    expect(igual.live).not.toHaveBeenCalled();
  });

  it("falha comum de rede NÃO grava pausa", async () => {
    const c = fakeCache();
    await setup({ live: { state: "unavailable", kind: "network", message: "fetch failed" }, snaps: [snap("linha-a-sip", 5, "2026-12-01T10:00:00Z")], cache: c }).ext.get();
    expect(c.sets.some((x) => x.key === "franchise:auth-paused")).toBe(false);
  });
});

describe("fallback e períodos", () => {
  const down: FranchiseResult = { state: "unavailable", kind: "network", message: "fetch failed" };

  it("snapshot de um período que já virou (o contador zerou) não é servido: unavailable", async () => {
    const old: SnapshotLine = { ...snap("linha-a-sip", 630, "2026-11-30T22:00:00Z"), usage: { ...usage(630), periodEnd: new Date("2026-11-30T23:00:00Z") } };
    const { ext } = setup({ live: down, snaps: [old, snap("linha-b-sip", 7, "2026-12-01T10:00:00Z")] });
    const body = await ext.get();
    expect(body?.accounts[0]).toEqual({ account: "linha-a-sip", status: "unavailable", external: false, fetched_at: null });
    expect(body?.accounts[1]).toMatchObject({ status: "ok", external: false, used: 7 });
  });

  it("snapshot sem data de fim de período continua valendo", async () => {
    const s: SnapshotLine = { ...snap("linha-a-sip", 5, "2026-12-01T10:00:00Z"), usage: { ...usage(5), periodEnd: null } };
    const body = await setup({ live: down, snaps: [s] }).ext.get();
    expect(body?.accounts[0]).toMatchObject({ status: "ok", external: false, period_end: null });
  });
});

describe("percent", () => {
  it("nunca mostra 100 enquanto a franquia não esgotou", async () => {
    const { ext } = setup({ live: ready([ok("linha-a-sip", 629.8), ok("linha-b-sip", 630), ok("linha-c-sip", 1)]) });
    const body = await ext.get();
    expect(body?.accounts[0]).toMatchObject({ percent: 99.9, level: "critical", exhausted: false });
    expect(body?.accounts[1]).toMatchObject({ percent: 100, level: "exhausted", exhausted: true });
  });
});

