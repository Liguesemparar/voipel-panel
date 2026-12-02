import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { apiTokens } from "@/db/schema";

export const TOKEN_PREFIX = "vp_";
/** `lastUsedAt` só é regravado depois deste intervalo (o PBX pode chamar a rota várias vezes por minuto). */
const LAST_USED_REFRESH_MS = 60_000;

/** Token como aparece na listagem: nunca traz o hash nem o texto do token. */
export type ApiTokenRow = {
  id: string;
  name: string;
  prefix: string;
  createdBy: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

export const createTokenInput = z.object({
  name: z.string().trim().min(1, "Informe um nome para o token.").max(60, "No máximo 60 caracteres."),
});

export const hashToken = (raw: string): string => createHash("sha256").update(raw).digest("hex");

const columns = {
  id: apiTokens.id,
  name: apiTokens.name,
  prefix: apiTokens.prefix,
  createdBy: apiTokens.createdBy,
  createdAt: apiTokens.createdAt,
  lastUsedAt: apiTokens.lastUsedAt,
  revokedAt: apiTokens.revokedAt,
};

/** Cria um token. O texto completo é devolvido UMA vez, aqui; depois só existe o hash. */
export async function createApiToken(
  db: Db,
  input: { name: string },
  createdBy: string,
): Promise<{ token: string; row: ApiTokenRow }> {
  const { name } = createTokenInput.parse(input);
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const [row] = await db
    .insert(apiTokens)
    .values({ name, prefix: token.slice(0, 8), tokenHash: hashToken(token), createdBy })
    .returning(columns);
  return { token, row };
}

export async function listApiTokens(db: Db): Promise<ApiTokenRow[]> {
  return db.select(columns).from(apiTokens).orderBy(desc(apiTokens.createdAt));
}

/** Revoga (mantém a linha, para histórico). `false` se o id não existe ou já estava revogado. */
export async function revokeApiToken(db: Db, id: string): Promise<boolean> {
  const rows = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), isNull(apiTokens.revokedAt)))
    .returning({ id: apiTokens.id });
  return rows.length > 0;
}

/** Confere o token recebido na API. `null` se não existe ou foi revogado. */
export async function verifyApiToken(
  db: Db,
  raw: string,
  now: Date = new Date(),
): Promise<{ id: string; name: string } | null> {
  if (!raw) return null;
  const [row] = await db
    .select({ id: apiTokens.id, name: apiTokens.name })
    .from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, hashToken(raw)), isNull(apiTokens.revokedAt)));
  if (!row) return null;

  // Melhor esforço: registrar o uso nunca pode derrubar a consulta do PBX.
  const stale = new Date(now.getTime() - LAST_USED_REFRESH_MS);
  await db
    .update(apiTokens)
    .set({ lastUsedAt: now })
    .where(and(eq(apiTokens.id, row.id), or(isNull(apiTokens.lastUsedAt), lt(apiTokens.lastUsedAt, stale))))
    .catch(() => undefined);
  return row;
}

/** `Authorization: Bearer <token>` → token; qualquer outra forma → `null`. */
export function parseBearer(header: string | null): string | null {
  const m = header?.match(/^Bearer ([^\s]+)$/i);
  return m ? m[1] : null;
}
