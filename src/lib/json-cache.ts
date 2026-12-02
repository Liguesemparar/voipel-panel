import { Redis } from "@upstash/redis";

/** Cache chave → JSON com TTL. Nunca lança: quem usa decide só se aproveita o cache, nunca depende dele. */
export type JsonCache = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
};

/** O pedaço do cliente Redis que usamos (o `Redis` da Upstash cabe aqui). */
export type RedisLike = {
  get(key: string): Promise<unknown>;
  set(key: string, value: string, opts: { ex: number }): Promise<unknown>;
};

const DEFAULT_TIMEOUT_MS = 1_500;

/** Corre contra um relógio: Redis lento vira "sem cache", não uma rota lenta. */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Redis: tempo esgotado")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export function createJsonCache(redis: RedisLike, opts: { timeoutMs?: number } = {}): JsonCache {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return {
    async get<T>(key: string): Promise<T | null> {
      try {
        const raw = await withTimeout(redis.get(key), timeoutMs);
        if (raw === null || raw === undefined) return null;
        // O SDK da Upstash desserializa JSON sozinho; outros clientes devolvem o texto.
        return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
      } catch {
        return null;
      }
    },
    async set(key, value, ttlSeconds) {
      try {
        await withTimeout(redis.set(key, JSON.stringify(value), { ex: ttlSeconds }), timeoutMs);
      } catch {
        // sem cache desta vez; a próxima leitura tenta de novo
      }
    },
  };
}

const clean = (v: string | undefined) => v?.trim() ?? "";

/**
 * Cache do Upstash a partir das variáveis de ambiente: `UPSTASH_REDIS_REST_*` ou, como a integração da Vercel as
 * injeta, `KV_REST_API_*`. Sem as duas (URL e token) devolve `undefined` e quem chama segue sem cache.
 */
export function createJsonCacheFromEnv(env: Record<string, string | undefined> = process.env): JsonCache | undefined {
  const url = clean(env.UPSTASH_REDIS_REST_URL) || clean(env.KV_REST_API_URL);
  const token = clean(env.UPSTASH_REDIS_REST_TOKEN) || clean(env.KV_REST_API_TOKEN);
  if (!url || !token) return undefined;
  // `retry: false`: o SDK tentaria de novo por vários segundos; aqui um erro vale "sem cache" na hora.
  return createJsonCache(new Redis({ url, token, retry: false }));
}
