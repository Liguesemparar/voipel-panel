import { afterEach, describe, expect, it, vi } from "vitest";
import { API_ENDPOINTS, GENERAL_SECTIONS } from "@/features/api-docs/registry";

const BASE = "https://painel.exemplo.com";

afterEach(() => vi.unstubAllEnvs());

describe("registro da documentação da API", () => {
  it("há ao menos um endpoint documentado", () => {
    expect(API_ENDPOINTS.length).toBeGreaterThan(0);
  });

  it("ids únicos em kebab-case e caminho sob /api/v1/", () => {
    const ids = API_ENDPOINTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of API_ENDPOINTS) {
      expect(e.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(e.path).toMatch(/^\/api\/v1\/[A-Za-z0-9{}/_-]+$/);
    }
  });

  it.each(API_ENDPOINTS.map((e) => [`${e.method} ${e.path}`, e] as const))("%s tem título, resumo e campos de resposta descritos", (_name, e) => {
    expect(e.title.trim()).not.toBe("");
    expect(e.summary.trim()).not.toBe("");
    expect(e.response.length).toBeGreaterThan(0);
    for (const group of e.response) {
      expect(group.title.trim()).not.toBe("");
      expect(group.fields.length).toBeGreaterThan(0);
      for (const f of group.fields) {
        expect(f.name.trim()).not.toBe("");
        expect(f.description.trim()).not.toBe("");
      }
    }
  });

  it.each(API_ENDPOINTS.map((e) => [`${e.method} ${e.path}`, e] as const))("%s documenta 401 e descreve cada código", (_name, e) => {
    expect(e.codes.map((c) => c.code)).toContain(401);
    for (const c of e.codes) expect(c.description.trim()).not.toBe("");
  });

  it.each(API_ENDPOINTS.map((e) => [`${e.method} ${e.path}`, e] as const))("%s tem exemplo coerente: chamada com o caminho e resposta em JSON válido", (_name, e) => {
    const ex = e.example(BASE);
    // Parte fixa do caminho (antes de um eventual segmento dinâmico {id}).
    expect(ex.request).toContain(`${BASE}${e.path.split("{")[0]}`);
    expect(ex.request).toContain("Authorization: Bearer SEU_TOKEN");
    if (e.method !== "GET") expect(ex.request).toContain(`-X ${e.method}`);
    expect(() => JSON.parse(ex.response)).not.toThrow();
  });

  it("os exemplos nunca usam as linhas reais do ambiente nem um token de verdade", () => {
    vi.stubEnv("PORTAONE_DC_ACCOUNTS", "linha-real-x-sip,linha-real-y-sip");
    for (const e of API_ENDPOINTS) {
      const dump = JSON.stringify(e.example(BASE));
      expect(dump).not.toContain("linha-real");
      expect(dump).not.toMatch(/vp_[A-Za-z0-9_-]{20,}/);
    }
  });

  it("seções gerais têm id único, título e texto", () => {
    const ids = GENERAL_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of GENERAL_SECTIONS) {
      expect(s.title.trim()).not.toBe("");
      expect(s.paragraphs.length).toBeGreaterThan(0);
    }
    expect(ids).toContain("autenticacao");
  });
});
