import { handleFranchise } from "@/features/franchise/route-handler";

export const dynamic = "force-dynamic";

/**
 * TEMPORÁRIO: esta rota devolve a lista vazia (sem consultar o portal DC) enquanto o login do portal está bloqueado,
 * para o PBX, que consulta sem parar, não ficar gerando tentativas. O comportamento completo está em `/api/v1/franchise2`.
 * Para voltar ao normal, defina `FRANCHISE_V1_LIVE=1` (e reimplante) ou remova este desvio.
 */
export async function GET(req: Request) {
  return handleFranchise(req, { blank: process.env.FRANCHISE_V1_LIVE !== "1" });
}
