import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DocsPage, { metadata } from "@/app/docs/page";
import { API_ENDPOINTS, GENERAL_SECTIONS } from "@/features/api-docs/registry";

afterEach(() => vi.unstubAllEnvs());
const html = () => renderToStaticMarkup(<DocsPage />);

describe("página pública /docs", () => {
  it("não é indexada por buscadores", () => {
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });

  it("mostra todas as seções gerais e um índice com âncora para cada uma", () => {
    const out = html();
    for (const s of GENERAL_SECTIONS) {
      expect(out).toContain(s.title);
      expect(out).toContain(`href="#${s.id}"`);
      expect(out).toContain(`id="${s.id}"`);
    }
  });

  it("mostra cada método do registro: método, caminho, âncora, campos e códigos", () => {
    const out = html();
    for (const e of API_ENDPOINTS) {
      expect(out).toContain(e.title);
      expect(out).toContain(e.path);
      expect(out).toContain(`id="${e.id}"`);
      expect(out).toContain(`href="#${e.id}"`);
      for (const g of e.response) for (const f of g.fields) expect(out).toContain(`>${f.name}<`);
      for (const c of e.codes) expect(out).toContain(`>${c.code}<`);
    }
  });

  it("usa a URL pública do painel nos exemplos (BETTER_AUTH_URL) ou um marcador", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://painel.exemplo.com/");
    expect(html()).toContain("https://painel.exemplo.com/api/v1/franchise");
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(html()).toContain("https://SEU-PAINEL/api/v1/franchise");
  });

  it("é pública e segura: exemplos fictícios, sem token real e sem as linhas do ambiente", () => {
    vi.stubEnv("PORTAONE_DC_ACCOUNTS", "linha-real-x-sip,linha-real-y-sip");
    const out = html();
    expect(out).not.toContain("linha-real");
    expect(out).not.toMatch(/vp_[A-Za-z0-9_-]{20,}/);
    expect(out).toContain("SEU_TOKEN");
    expect(out).toContain("linha-a-sip"); // linhas fictícias do exemplo
  });

  it("ensina onde obter o token", () => {
    expect(html()).toContain("Configurações");
  });
});
