import { createHash } from "node:crypto";
import type { JsonCache } from "@/lib/json-cache";

const KEY = "franchise:dc-credential";
const TTL_SECONDS = 30 * 24 * 3600;

type Saved = { slot: number; fp: string };

/** Impressão curta e irreversível da senha, só para saber se ainda é a mesma (a senha em si nunca vai para o Redis). */
const fingerprint = (secret: string) => createHash("sha256").update(secret).digest("hex").slice(0, 12);

/**
 * Lembra, no Redis, QUAL das senhas do portal DC funcionou por último (posição na lista, não a senha), para todas as
 * instâncias e deploys começarem por ela em vez de bater na recusada a cada login. Se a senha daquela posição mudar
 * nas variáveis de ambiente, a dica é descartada. Sem Redis, simplesmente não há dica (a memória do processo cobre).
 */
export function createCredentialHint(cache: JsonCache | undefined, secrets: string[]) {
  return {
    async preferred(): Promise<number | undefined> {
      const saved = await cache?.get<Saved>(KEY);
      if (!saved || !Number.isInteger(saved.slot) || saved.slot < 0 || saved.slot >= secrets.length) return undefined;
      return saved.fp === fingerprint(secrets[saved.slot]) ? saved.slot : undefined;
    },
    async onActive(slot: number): Promise<void> {
      if (secrets[slot] === undefined) return;
      await cache?.set(KEY, { slot, fp: fingerprint(secrets[slot]) } satisfies Saved, TTL_SECONDS);
    },
  };
}
