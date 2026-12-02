import { getDb } from "@/db/client";
import { parseBearer, verifyApiToken } from "@/features/api-tokens/service";
import { getExternalFranchise } from "@/features/franchise";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (error: string, status: number, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { ...NO_STORE, ...headers } });

/**
 * Franquia de minutos das linhas do portal DC, para o PBX decidir quando uma linha falha.
 * Autenticada por token (`Authorization: Bearer`), criado em Configurações → API externa. O `proxy.ts` não
 * intercepta `/api/v1`, então a checagem do token é daqui.
 */
export async function GET(req: Request) {
  const token = parseBearer(req.headers.get("authorization"));
  const caller = token ? await verifyApiToken(getDb(), token) : null;
  if (!caller) return fail("Token inválido ou ausente.", 401, { "WWW-Authenticate": "Bearer" });

  const data = await getExternalFranchise();
  if (data.state === "not-configured") return fail("Portal DC não configurado.", 503);
  if (data.state === "unavailable") return fail("Dados indisponíveis.", 503);
  return Response.json(data.body, { headers: NO_STORE });
}
