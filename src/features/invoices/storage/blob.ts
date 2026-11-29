import { get, put } from "@vercel/blob";
import type { InvoiceStorage } from "./types";

/**
 * Vercel Blob em modo PRIVADO: não existe URL pública; o download passa pela nossa rota autenticada.
 * A chave é determinística (sem sufixo aleatório) e sobrescreve, então regravar a mesma versão é idempotente.
 */
export class VercelBlobStorage implements InvoiceStorage {
  async put(key: string, data: Buffer): Promise<void> {
    await put(key, data, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/pdf" });
  }

  async get(key: string): Promise<Buffer | null> {
    const res = await get(key, { access: "private", useCache: false });
    if (!res || res.statusCode !== 200) return null;
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  }
}
