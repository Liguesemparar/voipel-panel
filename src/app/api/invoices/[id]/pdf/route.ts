import { getDb } from "@/db/client";
import { UnauthorizedError } from "@/features/auth/session";
import { invoiceFilename } from "@/features/invoices/format";
import { getInvoice } from "@/features/invoices/service";
import { getInvoiceStorage } from "@/features/invoices/storage";
import { requireApiUser } from "@/lib/auth-server";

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

  const base = invoiceFilename(inv.clientName, inv.periodStart, inv.revision);
  const inline = new URL(req.url).searchParams.get("inline") === "1"; // para visualizar no navegador (revisão antes do envio)
  const ascii = base.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "");
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(base)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
