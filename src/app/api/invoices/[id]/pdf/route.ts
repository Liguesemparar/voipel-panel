import { DateTime } from "luxon";
import { getDb } from "@/db/client";
import { UnauthorizedError } from "@/features/auth/session";
import { getInvoice } from "@/features/invoices/service";
import { getInvoiceStorage } from "@/features/invoices/storage";
import { requireApiUser } from "@/lib/auth-server";
import { ZONE } from "@/lib/time";

const json = (error: string, status: number) => Response.json({ error }, { status });

/** Download da conta arquivada. O arquivo é privado: só sai por aqui, com sessão. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireApiUser(req.headers);
  } catch (e) {
    if (e instanceof UnauthorizedError) return json("Não autenticado.", 401);
    throw e;
  }
  const { id } = await ctx.params;
  const inv = await getInvoice(getDb(), id);
  if (!inv) return json("Conta não encontrada.", 404);

  const file = await getInvoiceStorage().get(inv.storageKey);
  if (!file) return json("O arquivo desta conta não foi encontrado no armazenamento.", 404);

  const month = DateTime.fromJSDate(inv.periodStart, { zone: ZONE }).toFormat("yyyy-MM");
  const base = `Conta - ${inv.clientName} - ${month}${inv.revision > 1 ? ` (v${inv.revision})` : ""}.pdf`;
  const ascii = base.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "");
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(base)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
