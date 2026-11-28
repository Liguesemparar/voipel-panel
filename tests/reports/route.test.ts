import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ generate: vi.fn(), requireUser: vi.fn() }));
vi.mock("@/features/reports/generate", async (orig) => ({ ...(await orig<object>()), generateReport: h.generate }));
vi.mock("@/lib/auth-server", () => ({ requireApiUser: h.requireUser }));
vi.mock("@/features/sync/deps", () => ({ buildSyncDeps: () => ({}) }));
vi.mock("@/db/client", () => ({ getDb: () => ({ select: () => ({ from: () => ({ where: async () => [{ name: "Casa das Chaves" }] }) }) }) }));

import { GET } from "@/app/api/reports/[clientId]/[period]/route";
import { UnauthorizedError } from "@/features/auth/session";
import { SyncFailedError } from "@/features/reports/generate";

const call = (period: string) => GET(new Request("http://x"), { params: Promise.resolve({ clientId: "c1", period }) });

beforeEach(() => {
  h.generate.mockReset();
  h.requireUser.mockReset().mockResolvedValue({ userId: "u1", email: "a@b.c" });
});

describe("GET /api/reports/:clientId/:yyyy-mm", () => {
  it("devolve o PDF com nome de arquivo do cliente e período", async () => {
    h.generate.mockResolvedValue({ pdf: Buffer.from("%PDF-fake"), data: {} });
    const res = await call("2026-10");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("Casa das Chaves");
    expect(res.headers.get("content-disposition")).toContain("2026-10");
    expect(h.generate).toHaveBeenCalledWith(expect.anything(), { clientId: "c1", year: 2026, month: 10, userId: "u1" });
  });

  it("falha de sincronização → 502 com mensagem em português, sem PDF", async () => {
    h.generate.mockRejectedValue(new SyncFailedError([{ iCustomer: 1, message: "API fora" }]));
    const res = await call("2026-10");
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/PortaOne/);
  });

  it("sem sessão → 401 (sem redirecionar)", async () => {
    h.requireUser.mockRejectedValue(new UnauthorizedError());
    expect((await call("2026-10")).status).toBe(401);
    expect(h.generate).not.toHaveBeenCalled();
  });

  it("período inválido → 400", async () => {
    expect((await call("2026-13")).status).toBe(400);
    expect((await call("abc")).status).toBe(400);
  });
});
