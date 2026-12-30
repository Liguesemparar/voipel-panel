import { getDb } from "@/db/client";
import { authenticateApiToken, parseStaticTokenHashes } from "@/features/api-tokens/authenticate";
import { parseBearer, verifyApiToken } from "@/features/api-tokens/service";
import { getExternalFranchise } from "@/features/franchise";
import { createJsonCacheFromEnv } from "@/lib/json-cache";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (error: string, status: number, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { ...NO_STORE, ...headers } });

/**
 * Franquia de minutos das linhas do portal DC, para o PBX decidir quando uma linha falha.
 * Autenticada por token (`Authorization: Bearer`), criado em Configurações → API externa. O `proxy.ts` não
 * intercepta `/api/v1`, então a checagem do token é daqui.
 */
export async function handleFranchise(req: Request, opts: { blank?: boolean } = {}) {
  const token = parseBearer(req.headers.get("authorization"));
  const auth = token
    ? await authenticateApiToken(token, { verify: () => verifyApiToken(getDb(), token), cache: createJsonCacheFromEnv(), staticHashes: parseStaticTokenHashes(process.env.API_TOKEN_HASHES) })
    : ({ state: "invalid" } as const);
  if (auth.state === "unavailable") return fail("Banco de dados indisponível; tente novamente.", 503);
  if (auth.state === "invalid") return fail("Token inválido ou ausente.", 401, { "WWW-Authenticate": "Bearer" });

  // Modo temporário: resposta vazia, sem consultar o portal (nem o banco).
  if (opts.blank) return Response.json({ external: false, fetched_at: null, accounts: [] }, { headers: NO_STORE });

  const data = await getExternalFranchise();
  if (data.state === "not-configured") return fail("Portal DC não configurado.", 503);
  if (data.state === "unavailable") return fail("Dados indisponíveis.", 503);
  return Response.json(data.body, { headers: NO_STORE });
}
