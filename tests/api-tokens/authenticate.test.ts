import { describe, expect, it, vi } from "vitest";
import type { JsonCache } from "@/lib/json-cache";
import { hashToken } from "@/features/api-tokens/service";
import { authenticateApiToken, parseStaticTokenHashes } from "@/features/api-tokens/authenticate";

function memoryCache() {
  const store = new Map<string, unknown>();
  const cache: JsonCache = {
    async get<T>(k: string) {
      return (store.get(k) as T) ?? null;
    },
    async set(k, v) {
      store.set(k, v);
    },
  };
  return { cache, store };
}
const quota = () => Object.assign(new Error("Failed query"), { cause: Object.assign(new Error("quota"), { code: "53000" }) });
const TOKEN = "vp_SEGREDO-DO-TOKEN";

describe("authenticateApiToken", () => {
  it("token válido no banco → valid, e lembra no cache", async () => {
    const { cache, store } = memoryCache();
    const r = await authenticateApiToken(TOKEN, { verify: async () => ({ id: "t1", name: "PBX" }), cache });
    expect(r).toEqual({ state: "valid", id: "t1", name: "PBX" });
    expect(store.size).toBe(1);
  });

  it("nunca grava o token no cache (nem na chave)", async () => {
    const { cache, store } = memoryCache();
    await authenticateApiToken(TOKEN, { verify: async () => ({ id: "t1", name: "PBX" }), cache });
    expect(JSON.stringify([...store.entries()])).not.toContain("SEGREDO");
  });

  it("token inexistente/revogado → invalid", async () => {
    const { cache } = memoryCache();
    expect(await authenticateApiToken(TOKEN, { verify: async () => null, cache })).toEqual({ state: "invalid" });
  });

  it("banco fora do ar + token já visto antes → valid (do cache), sem depender do banco", async () => {
    const { cache } = memoryCache();
    await authenticateApiToken(TOKEN, { verify: async () => ({ id: "t1", name: "PBX" }), cache });
    const r = await authenticateApiToken(TOKEN, { verify: async () => Promise.reject(quota()), cache });
    expect(r).toEqual({ state: "valid", id: "t1", name: "PBX" });
  });

  it("banco fora do ar + token desconhecido → unavailable (nunca aceita no escuro)", async () => {
    const { cache } = memoryCache();
    expect(await authenticateApiToken(TOKEN, { verify: async () => Promise.reject(quota()), cache })).toEqual({ state: "unavailable" });
  });

  it("sem Redis e banco fora do ar → unavailable", async () => {
    expect(await authenticateApiToken(TOKEN, { verify: async () => Promise.reject(quota()) })).toEqual({ state: "unavailable" });
  });

  it("token revogado enquanto o banco estava de pé não volta a valer na queda", async () => {
    const { cache } = memoryCache();
    await authenticateApiToken(TOKEN, { verify: async () => ({ id: "t1", name: "PBX" }), cache });
    await authenticateApiToken(TOKEN, { verify: async () => null, cache }); // revogado, banco respondeu
    expect(await authenticateApiToken(TOKEN, { verify: async () => Promise.reject(quota()), cache })).toEqual({ state: "unavailable" });
  });

  it("com o banco de pé, o banco manda (o cache não pula a consulta)", async () => {
    const { cache } = memoryCache();
    const verify = vi.fn().mockResolvedValue({ id: "t1", name: "PBX" });
    await authenticateApiToken(TOKEN, { verify, cache });
    await authenticateApiToken(TOKEN, { verify, cache });
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it("erro que não é de indisponibilidade (bug) propaga", async () => {
    await expect(authenticateApiToken(TOKEN, { verify: async () => Promise.reject(new Error("boom")) })).rejects.toThrow("boom");
  });

  describe("tokens fixos por variável de ambiente (API_TOKEN_HASHES)", () => {
    const boom = () => Promise.reject(quota());

    it("token cujo hash está na lista vale SEM consultar o banco nem o Redis", async () => {
      const verify = vi.fn(boom);
      const get = vi.fn();
      const r = await authenticateApiToken(TOKEN, { verify, cache: { get, set: vi.fn() } as never, staticHashes: [hashToken(TOKEN)] });
      expect(r).toMatchObject({ state: "valid" });
      expect(verify).not.toHaveBeenCalled();
      expect(get).not.toHaveBeenCalled();
    });

    it("token que não está na lista segue o fluxo normal (banco)", async () => {
      const r = await authenticateApiToken(TOKEN, { verify: async () => ({ id: "t1", name: "PBX" }), staticHashes: [hashToken("vp_outro")] });
      expect(r).toEqual({ state: "valid", id: "t1", name: "PBX" });
    });

    it("lista vazia ou ausente não aceita nada", async () => {
      expect(await authenticateApiToken(TOKEN, { verify: boom, staticHashes: [] })).toEqual({ state: "unavailable" });
    });
  });
});

describe("parseStaticTokenHashes", () => {
  const h1 = hashToken("a");
  const h2 = hashToken("b");
  it("lê hashes separados por vírgula, espaço ou quebra de linha, ignorando maiúsculas e lixo", () => {
    expect(parseStaticTokenHashes(` ${h1.toUpperCase()},\n${h2} ; nao-e-hash, ${h1} `)).toEqual([h1, h2]);
  });
  it("ausente → lista vazia", () => {
    expect(parseStaticTokenHashes(undefined)).toEqual([]);
    expect(parseStaticTokenHashes("")).toEqual([]);
  });
  it("um token em texto puro colado por engano NÃO vira hash aceito", () => {
    expect(parseStaticTokenHashes("vp_alguma-coisa")).toEqual([]);
  });
});
