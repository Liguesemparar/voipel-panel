/** Onde ficam os PDFs das contas. Chaves como `invoices/<clientId>/<AAAA-MM-DD>_r<versão>.pdf`. */
export interface InvoiceStorage {
  /** Grava (ou sobrescreve) o arquivo. */
  put(key: string, data: Buffer): Promise<void>;
  /** Lê o arquivo; `null` se não existir. */
  get(key: string): Promise<Buffer | null>;
}
