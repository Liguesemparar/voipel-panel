import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const blob = vi.hoisted(() => ({ files: new Map<string, Buffer>(), putCalls: [] as { key: string; opts: Record<string, unknown> }[], getCalls: [] as { key: string; opts: Record<string, unknown> }[] }));
vi.mock("@vercel/blob", () => ({
  put: vi.fn(async (key: string, body: Buffer, opts: Record<string, unknown>) => {
    blob.files.set(key, Buffer.from(body));
    blob.putCalls.push({ key, opts });
    return { pathname: key };
  }),
  get: vi.fn(async (key: string, opts: Record<string, unknown>) => {
    blob.getCalls.push({ key, opts });
    const f = blob.files.get(key);
    if (!f) return null;
    return { statusCode: 200, stream: new Response(new Uint8Array(f)).body, blob: { size: f.length } };
  }),
}));

import { LocalFileStorage } from "@/features/invoices/storage/local";
import { VercelBlobStorage } from "@/features/invoices/storage/blob";
import { getInvoiceStorage } from "@/features/invoices/storage";

const pdf = Buffer.from("%PDF-1.3 conteúdo de teste");

describe("LocalFileStorage", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "voipel-storage-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("grava e lê de volta, criando as pastas necessárias", async () => {
    const s = new LocalFileStorage(dir);
    await s.put("invoices/c1/2026-10-01_r1.pdf", pdf);
    expect(await s.get("invoices/c1/2026-10-01_r1.pdf")).toEqual(pdf);
    expect(await readFile(path.join(dir, "invoices/c1/2026-10-01_r1.pdf"))).toEqual(pdf);
  });

  it("arquivo inexistente devolve null", async () => {
    expect(await new LocalFileStorage(dir).get("nao/existe.pdf")).toBeNull();
  });

  it("gravar de novo na mesma chave sobrescreve", async () => {
    const s = new LocalFileStorage(dir);
    await s.put("a.pdf", Buffer.from("v1"));
    await s.put("a.pdf", Buffer.from("v2"));
    expect((await s.get("a.pdf"))!.toString()).toBe("v2");
  });

  it.each(["../fora.pdf", "a/../../fora.pdf", "/etc/passwd", "a\\..\\b.pdf", ""])("recusa chave perigosa %j", async (key) => {
    const s = new LocalFileStorage(dir);
    await expect(s.put(key, pdf)).rejects.toThrow(/chave/i);
    await expect(s.get(key)).rejects.toThrow(/chave/i);
  });
});

describe("VercelBlobStorage", () => {
  beforeEach(() => {
    blob.files.clear();
    blob.putCalls.length = 0;
    blob.getCalls.length = 0;
  });

  it("grava como PRIVADO, sobrescrevendo e sem sufixo aleatório (a chave é determinística)", async () => {
    await new VercelBlobStorage().put("invoices/c1/2026-10-01_r1.pdf", pdf);
    expect(blob.putCalls[0]).toMatchObject({
      key: "invoices/c1/2026-10-01_r1.pdf",
      opts: { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/pdf" },
    });
  });

  it("lê o PDF de volta pelo pathname, com acesso privado e sem cache", async () => {
    const s = new VercelBlobStorage();
    await s.put("a.pdf", pdf);
    expect(await s.get("a.pdf")).toEqual(pdf);
    expect(blob.getCalls[0]).toMatchObject({ key: "a.pdf", opts: { access: "private", useCache: false } });
  });

  it("inexistente devolve null", async () => {
    expect(await new VercelBlobStorage().get("nao.pdf")).toBeNull();
  });
});

describe("getInvoiceStorage (escolha por ambiente)", () => {
  it("com credencial do Blob usa o Vercel Blob", () => {
    expect(getInvoiceStorage({ BLOB_READ_WRITE_TOKEN: "t" })).toBeInstanceOf(VercelBlobStorage);
    expect(getInvoiceStorage({ BLOB_STORE_ID: "store_1" })).toBeInstanceOf(VercelBlobStorage);
  });

  it("fora da Vercel, sem Blob, usa a pasta local (padrão .storage/invoices ou INVOICE_STORAGE_DIR)", () => {
    expect(getInvoiceStorage({})).toBeInstanceOf(LocalFileStorage);
    const custom = getInvoiceStorage({ INVOICE_STORAGE_DIR: "/tmp/x" }) as LocalFileStorage;
    expect(custom.root).toBe("/tmp/x");
    expect((getInvoiceStorage({}) as LocalFileStorage).root).toBe(path.resolve(process.cwd(), ".storage/invoices"));
  });

  it("na Vercel sem Blob configurado falha com mensagem clara (disco da função é efêmero)", () => {
    expect(() => getInvoiceStorage({ VERCEL: "1" })).toThrow(/armazenamento/i);
  });
});
