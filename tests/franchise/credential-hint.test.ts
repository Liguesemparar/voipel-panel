import { describe, expect, it } from "vitest";
import type { JsonCache } from "@/lib/json-cache";
import { createCredentialHint } from "@/features/franchise/credential-hint";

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

describe("createCredentialHint", () => {
  it("sem nada salvo, não opina", async () => {
    const { cache } = memoryCache();
    expect(await createCredentialHint(cache, ["a", "b"]).preferred()).toBeUndefined();
  });

  it("guarda qual senha funcionou e devolve a mesma posição depois (mesmo noutra instância)", async () => {
    const { cache } = memoryCache();
    await createCredentialHint(cache, ["a", "b"]).onActive(1);
    expect(await createCredentialHint(cache, ["a", "b"]).preferred()).toBe(1);
  });

  it("nunca grava a senha, nem em texto puro", async () => {
    const { cache, store } = memoryCache();
    await createCredentialHint(cache, ["SENHA-SECRETA-A", "SENHA-SECRETA-B"]).onActive(0);
    expect(JSON.stringify([...store.values()])).not.toContain("SENHA-SECRETA");
  });

  it("ignora a dica se a senha daquela posição foi trocada nas variáveis (ex.: novo deploy)", async () => {
    const { cache } = memoryCache();
    await createCredentialHint(cache, ["a", "b"]).onActive(1);
    expect(await createCredentialHint(cache, ["a", "b-nova"]).preferred()).toBeUndefined();
  });

  it("sem Redis, funciona como se não houvesse dica", async () => {
    const h = createCredentialHint(undefined, ["a", "b"]);
    await expect(h.onActive(1)).resolves.toBeUndefined();
    expect(await h.preferred()).toBeUndefined();
  });
});
