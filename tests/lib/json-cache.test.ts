import { describe, expect, it, vi } from "vitest";
import { createJsonCache, createJsonCacheFromEnv } from "@/lib/json-cache";

type SetCall = { key: string; value: string; opts: { ex: number } };

/** Redis falso em memória: guarda o que o cache grava e devolve o que for configurado. */
function fakeRedis(over: { get?: () => Promise<unknown>; set?: () => Promise<unknown> } = {}) {
  const store = new Map<string, unknown>();
  const sets: SetCall[] = [];
  return {
    store,
    sets,
    client: {
      get: over.get ?? (async (key: string) => store.get(key) ?? null),
      set:
        over.set ??
        (async (key: string, value: string, opts: { ex: number }) => {
          sets.push({ key, value, opts });
          store.set(key, value);
          return "OK";
        }),
    },
  };
}

describe("createJsonCache", () => {
  it("grava como JSON com o TTL em segundos", async () => {
    const r = fakeRedis();
    await createJsonCache(r.client).set("k", { a: 1, b: ["x"] }, 30);
    expect(r.sets).toEqual([{ key: "k", value: JSON.stringify({ a: 1, b: ["x"] }), opts: { ex: 30 } }]);
  });

  it("lê uma string JSON", async () => {
    const r = fakeRedis();
    r.store.set("k", JSON.stringify({ a: 1 }));
    expect(await createJsonCache(r.client).get("k")).toEqual({ a: 1 });
  });

  it("lê um objeto já desserializado (o SDK da Upstash faz isso sozinho)", async () => {
    const r = fakeRedis();
    r.store.set("k", { a: 1 });
    expect(await createJsonCache(r.client).get("k")).toEqual({ a: 1 });
  });

  it("chave ausente → null", async () => {
    expect(await createJsonCache(fakeRedis().client).get("nada")).toBeNull();
  });

  it("erro do Redis: get → null e set não lança", async () => {
    const boom = fakeRedis({ get: () => Promise.reject(new Error("down")), set: () => Promise.reject(new Error("down")) });
    const cache = createJsonCache(boom.client);
    expect(await cache.get("k")).toBeNull();
    await expect(cache.set("k", { a: 1 }, 30)).resolves.toBeUndefined();
  });

  it("Redis que nunca responde → null / no-op dentro do timeout", async () => {
    const never = new Promise<never>(() => undefined);
    const hung = fakeRedis({ get: () => never, set: () => never });
    const cache = createJsonCache(hung.client, { timeoutMs: 20 });
    const t0 = Date.now();
    expect(await cache.get("k")).toBeNull();
    await expect(cache.set("k", 1, 30)).resolves.toBeUndefined();
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("JSON inválido guardado → null", async () => {
    const r = fakeRedis();
    r.store.set("k", "{isto não é json");
    expect(await createJsonCache(r.client).get("k")).toBeNull();
  });

  it("não deixa timers pendentes depois de uma resposta rápida", async () => {
    vi.useFakeTimers();
    try {
      const r = fakeRedis();
      r.store.set("k", JSON.stringify(1));
      await createJsonCache(r.client).get("k");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("createJsonCacheFromEnv", () => {
  it("usa UPSTASH_REDIS_REST_*", () => {
    expect(createJsonCacheFromEnv({ UPSTASH_REDIS_REST_URL: "https://x.upstash.io", UPSTASH_REDIS_REST_TOKEN: "t" })).toBeDefined();
  });

  it("cai para KV_REST_API_* (o que a integração da Vercel injeta)", () => {
    expect(createJsonCacheFromEnv({ KV_REST_API_URL: "https://x.upstash.io", KV_REST_API_TOKEN: "t" })).toBeDefined();
  });

  it("sem variáveis, ou com uma só, não há cache", () => {
    expect(createJsonCacheFromEnv({})).toBeUndefined();
    expect(createJsonCacheFromEnv({ UPSTASH_REDIS_REST_URL: "https://x.upstash.io" })).toBeUndefined();
    expect(createJsonCacheFromEnv({ UPSTASH_REDIS_REST_URL: "  ", UPSTASH_REDIS_REST_TOKEN: "t" })).toBeUndefined();
  });
});
