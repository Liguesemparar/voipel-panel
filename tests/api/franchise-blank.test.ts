import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ verify: vi.fn(), external: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/features/api-tokens/service", async (orig) => ({ ...(await orig<object>()), verifyApiToken: h.verify }));
vi.mock("@/features/franchise", () => ({ getExternalFranchise: h.external }));

import { GET } from "@/app/api/v1/franchise/route";

const BLANK = { external: false, fetched_at: null, accounts: [] };
const BODY = { external: true, fetched_at: "2026-12-01T12:00:00.000Z", accounts: [{ account: "linha-a-sip", status: "ok", external: true }] };
const call = (authorization?: string) =>
  GET(new Request("http://x/api/v1/franchise", { headers: authorization === undefined ? {} : { authorization } }));

beforeEach(() => {
  h.verify.mockReset().mockResolvedValue({ id: "t1", name: "PBX" });
  h.external.mockReset().mockResolvedValue({ state: "ready", body: BODY });
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/v1/franchise (temporariamente em branco)", () => {
  it("token válido → 200 com resposta em branco e SEM consultar o portal", async () => {
    const res = await call("Bearer vp_ok");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(BLANK);
    expect(h.external).not.toHaveBeenCalled();
  });

  it("continua autenticada: sem token ou token inválido → 401", async () => {
    expect((await call()).status).toBe(401);
    h.verify.mockResolvedValue(null);
    expect((await call("Bearer vp_ruim")).status).toBe(401);
    expect(h.external).not.toHaveBeenCalled();
  });

  it("FRANCHISE_V1_LIVE=1 devolve a rota ao comportamento real", async () => {
    vi.stubEnv("FRANCHISE_V1_LIVE", "1");
    const res = await call("Bearer vp_ok");
    expect(await res.json()).toEqual(BODY);
    expect(h.external).toHaveBeenCalledTimes(1);
  });
});
