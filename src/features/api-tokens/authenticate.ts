import { isDbUnavailable } from "@/db/unavailable";
import type { JsonCache } from "@/lib/json-cache";
import { timingSafeEqual } from "node:crypto";
import { hashToken } from "./service";

export type ApiAuth =
  | { state: "valid"; id: string; name: string }
  | { state: "invalid" }
  /** Não deu para conferir: o banco está inacessível e este token não é conhecido. */
  | { state: "unavailable" };

type Known = { ok: true; id: string; name: string } | { ok: false };

/** Quanto tempo o último veredito conhecido vale para quando o banco cai (só é usado durante a queda). */
const KNOWN_TTL_SECONDS = 7 * 24 * 3600;
const keyOf = (raw: string) => `api-token:v1:${hashToken(raw)}`;

/** `API_TOKEN_HASHES`: hashes SHA-256 (64 hex) separados por vírgula/espaço/quebra de linha; o que não for hash é ignorado. */
export function parseStaticTokenHashes(value: string | undefined): string[] {
  const out = (value ?? "").split(/[\s,;]+/).map((v) => v.toLowerCase()).filter((v) => /^[0-9a-f]{64}$/.test(v));
  return [...new Set(out)];
}

const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Confere o token da API. Primeiro os tokens FIXOS da variável de ambiente (`staticHashes`): valem sem banco e sem
 * Redis, e só se revogam tirando o hash da variável e reimplantando. O banco continua mandando enquanto responde (revogar vale na hora). Quando ele está
 * inacessível (quota, conexão), vale o último veredito guardado no Redis para aquele token: o PBX segue consultando
 * rotas que não dependem do banco. Token nunca visto durante a queda não é aceito (`unavailable`, não `invalid`).
 * No cache fica só o hash do token, nunca o texto.
 */
export async function authenticateApiToken(
  raw: string,
  deps: { verify: () => Promise<{ id: string; name: string } | null>; cache?: JsonCache; staticHashes?: string[] },
): Promise<ApiAuth> {
  if (deps.staticHashes?.length) {
    const h = hashToken(raw);
    if (deps.staticHashes.some((s) => sameHash(s, h))) return { state: "valid", id: `env:${h.slice(0, 8)}`, name: "Token fixo (variável de ambiente)" };
  }
  const key = keyOf(raw);
  try {
    const row = await deps.verify();
    await deps.cache?.set(key, (row ? { ok: true, id: row.id, name: row.name } : { ok: false }) satisfies Known, KNOWN_TTL_SECONDS);
    return row ? { state: "valid", id: row.id, name: row.name } : { state: "invalid" };
  } catch (err) {
    if (!isDbUnavailable(err)) throw err;
    const known = await deps.cache?.get<Known>(key);
    return known?.ok ? { state: "valid", id: known.id, name: known.name } : { state: "unavailable" };
  }
}
