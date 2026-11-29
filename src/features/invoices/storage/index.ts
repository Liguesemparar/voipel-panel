import path from "node:path";
import { VercelBlobStorage } from "./blob";
import { LocalFileStorage } from "./local";
import type { InvoiceStorage } from "./types";

export type { InvoiceStorage } from "./types";

type Env = Record<string, string | undefined>;

/**
 * Escolhe o armazenamento pelo ambiente: Vercel Blob (privado) quando há credencial do Blob;
 * pasta local fora da Vercel. Na Vercel sem Blob falha cedo — o disco da função não é persistente.
 */
export function getInvoiceStorage(env: Env = process.env): InvoiceStorage {
  if (env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID) return new VercelBlobStorage();
  if (env.VERCEL) {
    throw new Error("Armazenamento das contas não configurado: conecte um Vercel Blob (privado) ao projeto (BLOB_READ_WRITE_TOKEN ou BLOB_STORE_ID).");
  }
  return new LocalFileStorage(env.INVOICE_STORAGE_DIR ?? path.resolve(process.cwd(), ".storage/invoices"));
}
