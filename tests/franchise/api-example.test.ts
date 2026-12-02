import { describe, expect, it } from "vitest";
import { API_FIELDS, API_RESPONSE_CODES, apiBaseUrl, buildApiExample } from "@/features/franchise/api-example";

const LINE_KEYS = [
  "account",
  "status",
  "external",
  "fetched_at",
  "unit",
  "used",
  "limit",
  "remaining",
  "percent",
  "level",
  "exhausted",
  "blocks_when_exhausted",
  "period_end",
];

describe("buildApiExample", () => {
  it("o curl usa a URL base sem barra final e o caminho /api/v1/franchise", () => {
    const { curl } = buildApiExample({ baseUrl: "https://painel.exemplo.com/", accounts: [] });
    expect(curl).toBe('curl -s -H "Authorization: Bearer SEU_TOKEN" https://painel.exemplo.com/api/v1/franchise');
  });

  it("a resposta é JSON válido com exatamente os campos do contrato", () => {
    const body = JSON.parse(buildApiExample({ baseUrl: "https://x.exemplo.com", accounts: [] }).response);
    expect(Object.keys(body)).toEqual(["external", "fetched_at", "accounts"]);
    expect(Object.keys(body.accounts[0])).toEqual(LINE_KEYS);
    expect(body.accounts[0].external).toBe(true);
  });

  it("usa as contas informadas, na ordem", () => {
    const body = JSON.parse(buildApiExample({ baseUrl: "https://x.exemplo.com", accounts: ["linha-z-sip", "linha-y-sip"] }).response);
    expect(body.accounts.map((a: { account: string }) => a.account)).toEqual(["linha-z-sip", "linha-y-sip"]);
  });

  it("sem contas usa as 3 fictícias", () => {
    const body = JSON.parse(buildApiExample({ baseUrl: "https://x.exemplo.com", accounts: [] }).response);
    expect(body.accounts.map((a: { account: string }) => a.account)).toEqual(["linha-a-sip", "linha-b-sip", "linha-c-sip"]);
  });

  it("os números do exemplo são coerentes (restante = limite − usado; percent = usado/limite)", () => {
    const { accounts } = JSON.parse(buildApiExample({ baseUrl: "https://x.exemplo.com", accounts: ["a", "b", "c", "d"] }).response);
    for (const l of accounts) {
      expect(l.remaining).toBeCloseTo(Math.max(l.limit - l.used, 0), 5);
      expect(l.percent).toBeCloseTo((l.used / l.limit) * 100, 0);
      expect(l.exhausted).toBe(l.level === "exhausted");
    }
  });
});

describe("API_FIELDS", () => {
  it("documenta todos os campos da resposta e de cada linha", () => {
    const body = JSON.parse(buildApiExample({ baseUrl: "https://x.exemplo.com", accounts: [] }).response);
    const top = API_FIELDS.filter((f) => f.scope === "resposta").map((f) => f.name);
    const line = API_FIELDS.filter((f) => f.scope === "linha").map((f) => f.name);
    expect(top.sort()).toEqual(Object.keys(body).sort());
    expect(line.sort()).toEqual(Object.keys(body.accounts[0]).sort());
  });

  it("orienta a decidir por `exhausted` e a olhar `fetched_at` quando external é false", () => {
    const text = API_FIELDS.map((f) => f.description).join(" ");
    expect(text).toMatch(/exhausted/);
    expect(text).toMatch(/fetched_at/);
  });
});

describe("API_RESPONSE_CODES", () => {
  it("documenta 200, 401 e 503", () => {
    expect(API_RESPONSE_CODES.map((c) => c.code)).toEqual([200, 401, 503]);
  });
});

describe("apiBaseUrl", () => {
  it("usa BETTER_AUTH_URL sem a barra final", () => {
    expect(apiBaseUrl({ BETTER_AUTH_URL: "https://painel.exemplo.com/" })).toBe("https://painel.exemplo.com");
  });
  it("sem a variável usa um marcador para o usuário trocar", () => {
    expect(apiBaseUrl({})).toBe("https://SEU-PAINEL");
    expect(apiBaseUrl({ BETTER_AUTH_URL: "  " })).toBe("https://SEU-PAINEL");
  });
});
