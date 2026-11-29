import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ requireUser: vi.fn(), getInvoice: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/auth-server", () => ({ requireApiUser: h.requireUser }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/features/invoices/service", () => ({ getInvoice: h.getInvoice }));
vi.mock("@/features/invoices/storage", () => ({ getInvoiceStorage: () => ({ get: h.get }) }));

import { GET } from "@/app/api/invoices/[id]/pdf/route";
import { UnauthorizedError } from "@/features/auth/session";

const ID = "11111111-2222-3333-4444-555555555555";
const call = (id = ID) => GET(new Request("http://x"), { params: Promise.resolve({ id }) });
const inv = (over: Record<string, unknown> = {}) => ({
  id: ID,
  clientName: "Casa das Chaves",
  periodStart: new Date("2026-10-01T03:00:00Z"),
  revision: 1,
  storageKey: "invoices/c/2026-10-01_r1.pdf",
  ...over,
});

beforeEach(() => {
  h.requireUser.mockReset().mockResolvedValue({ userId: "u1", email: "a@b.c", role: "common" });
  h.getInvoice.mockReset();
  h.get.mockReset();
});

describe("GET /api/invoices/:id/pdf", () => {
  it("sem sessão → 401 e não toca no armazenamento", async () => {
    h.requireUser.mockRejectedValue(new UnauthorizedError());
    expect((await call()).status).toBe(401);
    expect(h.get).not.toHaveBeenCalled();
  });

  it("devolve o PDF arquivado, privado e sem cache, com nome de arquivo do cliente e do período", async () => {
    h.getInvoice.mockResolvedValue(inv());
    h.get.mockResolvedValue(Buffer.from("%PDF-1.3 conteudo"));
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toContain("private");
    expect(res.headers.get("cache-control")).toContain("no-store");
    const cd = res.headers.get("content-disposition")!;
    expect(cd).toContain("attachment");
    expect(cd).toContain("Conta - Casa das Chaves - 2026-10.pdf");
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("%PDF-1.3 conteudo");
    expect(h.get).toHaveBeenCalledWith("invoices/c/2026-10-01_r1.pdf");
  });

  it("versões depois da primeira levam o número no nome do arquivo", async () => {
    h.getInvoice.mockResolvedValue(inv({ revision: 2 }));
    h.get.mockResolvedValue(Buffer.from("%PDF"));
    expect((await call()).headers.get("content-disposition")).toContain("(v2)");
  });

  it("conta inexistente → 404", async () => {
    h.getInvoice.mockResolvedValue(null);
    expect((await call("lixo")).status).toBe(404);
  });

  it("registro existe mas o arquivo sumiu do armazenamento → 404 com mensagem clara", async () => {
    h.getInvoice.mockResolvedValue(inv());
    h.get.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/arquivo/i);
  });
});
