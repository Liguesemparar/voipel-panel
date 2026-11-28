import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { clients } from "@/db/schema";
import { ClientNotFoundError, generateReport, SyncBusyError, SyncFailedError } from "@/features/reports/generate";
import { buildSyncDeps } from "@/features/sync/deps";
import { UnauthorizedError } from "@/features/auth/session";
import { requireApiUser } from "@/lib/auth-server";

export const maxDuration = 300;

const json = (error: string, status: number) => Response.json({ error }, { status });

/** `GET /api/reports/:clientId/:yyyy-mm` — `yyyy-mm` é o mês em que o período começa. */
export async function GET(req: Request, ctx: { params: Promise<{ clientId: string; period: string }> }) {
  const { clientId, period } = await ctx.params;
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  if (!m) return json("Período inválido. Use o formato AAAA-MM.", 400);

  let user;
  try {
    user = await requireApiUser(req.headers);
  } catch (e) {
    if (e instanceof UnauthorizedError) return json("Não autenticado.", 401);
    throw e;
  }

  try {
    const { pdf } = await generateReport(buildSyncDeps(), {
      clientId,
      year: Number(m[1]),
      month: Number(m[2]),
      userId: user.userId,
    });
    const [c] = await getDb().select({ name: clients.name }).from(clients).where(eq(clients.id, clientId));
    const base = `Extrato - ${c?.name ?? "cliente"} - ${period}.pdf`;
    const ascii = base.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(base)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof SyncFailedError) {
      return json("Não foi possível atualizar os dados no PortaOne. Nenhum PDF foi gerado; tente novamente em instantes.", 502);
    }
    if (e instanceof SyncBusyError) return json("Outra sincronização está em andamento. Tente novamente em instantes.", 503);
    if (e instanceof ClientNotFoundError) return json("Cliente não encontrado.", 404);
    throw e;
  }
}
