import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiUsageCard } from "@/app/(app)/settings/api-usage-card";
import { API_FIELDS, buildApiExample } from "@/features/franchise/api-example";

const example = buildApiExample({ baseUrl: "https://painel.exemplo.com", accounts: ["linha-a-sip", "linha-b-sip"] });
const html = (over: Partial<Parameters<typeof ApiUsageCard>[0]> = {}) => renderToStaticMarkup(<ApiUsageCard example={example} sampleAccounts={false} {...over} />);

describe("ApiUsageCard", () => {
  it("mostra o curl e a resposta de exemplo", () => {
    const out = html();
    expect(out).toContain("curl -s -H");
    expect(out).toContain("https://painel.exemplo.com/api/v1/franchise");
    expect(out).toContain("&quot;accounts&quot;");
    expect(out).toContain("linha-a-sip");
  });

  it("lista todos os campos e os códigos de resposta", () => {
    const out = html();
    for (const f of API_FIELDS) expect(out).toContain(`>${f.name}<`);
    for (const code of ["200", "401", "503"]) expect(out).toContain(`>${code}<`);
  });

  it("orienta o PBX a decidir por accounts[].exhausted e a conferir fetched_at quando external é false", () => {
    const out = html();
    expect(out).toContain("Como o PBX deve decidir");
    expect(out).toContain("accounts[].exhausted");
    expect(out).toContain("confira <code");
  });

  it("com linhas fictícias (portal DC não configurado) avisa disso", () => {
    expect(html({ sampleAccounts: true })).toContain("não está configurado");
    expect(html({ sampleAccounts: false })).not.toContain("não está configurado");
  });

  it("linka para a documentação pública completa (/docs), em outra aba", () => {
    const out = html();
    expect(out).toMatch(/<a[^>]*href="\/docs"[^>]*>/);
    expect(out).toContain("Documentação completa");
    expect(out).toMatch(/<a[^>]*href="\/docs"[^>]*target="_blank"|<a[^>]*target="_blank"[^>]*href="\/docs"/);
  });
});
