import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ verify: vi.fn(), external: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/features/api-tokens/service", async (orig) => ({ ...(await orig<object>()), verifyApiToken: h.verify }));
vi.mock("@/features/franchise", () => ({ getExternalFranchise: h.external }));

import { GET } from "@/app/api/v1/franchise2/route";

const BODY = { external: true, fetched_at: "2026-12-01T12:00:00.000Z", accounts: [{ account: "linha-a-sip", status: "ok", external: true }] };
const call = (authorization?: string) =>
  GET(new Request("http://x/api/v1/franchise2", { headers: authorization === undefined ? {} : { authorization } }));

beforeEach(() => {
  h.verify.mockReset().mockResolvedValue({ id: "t1", name: "PBX" });
  h.external.mockReset().mockResolvedValue({ state: "ready", body: BODY });
});

describe("GET /api/v1/franchise2", () => {
  it("sem cabeçalho → 401 com WWW-Authenticate, sem consultar nada", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
    expect(await res.json()).toEqual({ error: "Token inválido ou ausente." });
    expect(h.verify).not.toHaveBeenCalled();
    expect(h.external).not.toHaveBeenCalled();
  });

  it.each(["Basic abc", "Bearer", "Bearer ", "Bearer a b", "abc"])("cabeçalho malformado %j → 401", async (header) => {
    expect((await call(header)).status).toBe(401);
    expect(h.verify).not.toHaveBeenCalled();
  });

  it("token desconhecido ou revogado → 401 e não consulta o portal", async () => {
    h.verify.mockResolvedValue(null);
    expect((await call("Bearer vp_qualquer")).status).toBe(401);
    expect(h.external).not.toHaveBeenCalled();
  });

  it("banco indisponível para validar o token (e token nunca visto) → 503, sem tratar como token inválido", async () => {
    h.verify.mockRejectedValue(Object.assign(new Error("Failed query"), { cause: { code: "53000" } }));
    const res = await call("Bearer vp_ok");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Banco de dados indisponível; tente novamente." });
    expect(h.external).not.toHaveBeenCalled();
  });

  it("DC não configurado → 503", async () => {
    h.external.mockResolvedValue({ state: "not-configured", missing: ["PORTAONE_DC_BASE_URL"], invalid: [] });
    const res = await call("Bearer vp_ok");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Portal DC não configurado." });
  });

  it("nada disponível (nem fallback) → 503", async () => {
    h.external.mockResolvedValue({ state: "unavailable" });
    const res = await call("Bearer vp_ok");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Dados indisponíveis." });
  });

  it("token válido → 200 com o corpo e sem cache de navegador/CDN", async () => {
    const res = await call("Bearer vp_ok");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(BODY);
    expect(h.verify).toHaveBeenCalledWith(expect.anything(), "vp_ok");
  });

  it("o esquema Bearer vale em qualquer caixa", async () => {
    expect((await call("bearer vp_ok")).status).toBe(200);
  });
});
