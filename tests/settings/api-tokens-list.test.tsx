import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiTokensList } from "@/app/(app)/settings/api-tokens-list";
import { hashToken, type ApiTokenRow } from "@/features/api-tokens/service";

const FULL_TOKEN = "vp_" + "A".repeat(43);
const row = (over: Partial<ApiTokenRow> = {}): ApiTokenRow => ({
  id: "11111111-1111-1111-1111-111111111111",
  name: "PBX principal",
  prefix: FULL_TOKEN.slice(0, 8),
  createdBy: "u1",
  createdAt: new Date("2026-12-01T12:00:00Z"),
  lastUsedAt: null,
  revokedAt: null,
  ...over,
});
const html = (tokens: ApiTokenRow[]) => renderToStaticMarkup(<ApiTokensList tokens={tokens} />);

describe("ApiTokensList", () => {
  it("mostra nome e prefixo, nunca um token completo nem o hash", () => {
    const out = html([row()]);
    expect(out).toContain("PBX principal");
    expect(out).toContain("vp_AAAAA");
    expect(out).not.toContain(FULL_TOKEN);
    expect(out).not.toContain(hashToken(FULL_TOKEN));
    expect(out).not.toMatch(/vp_[A-Za-z0-9_-]{20,}/);
  });

  it("token ativo tem situação Ativo e botão de revogar", () => {
    const out = html([row()]);
    expect(out).toContain("Ativo");
    expect(out).toContain("Revogar PBX principal");
  });

  it("token nunca usado mostra 'Nunca usado'; usado mostra a data em horário de Brasília", () => {
    expect(html([row()])).toContain("Nunca usado");
    const used = html([row({ lastUsedAt: new Date("2026-12-01T15:30:00Z") })]);
    expect(used).toContain("01/12/2026 12:30");
    expect(used).not.toContain("Nunca usado");
  });

  it("token revogado mostra Revogado e não tem o botão de revogar", () => {
    const out = html([row({ revokedAt: new Date("2026-12-02T10:00:00Z") })]);
    expect(out).toContain("Revogado");
    expect(out).not.toContain("Revogar PBX principal");
  });

  it("lista vazia mostra 'Nenhum token criado.'", () => {
    expect(html([])).toContain("Nenhum token criado.");
  });
});
