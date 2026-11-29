import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { InvoiceStorage } from "./types";

/** Armazenamento em disco, para desenvolvimento (na Vercel o disco da função é efêmero). */
export class LocalFileStorage implements InvoiceStorage {
  readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  private resolve(key: string): string {
    if (!key || key.startsWith("/") || key.includes("\\") || key.split("/").includes("..")) {
      throw new Error(`Chave de armazenamento inválida: "${key}"`);
    }
    return path.join(this.root, key);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const file = this.resolve(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.resolve(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
}
