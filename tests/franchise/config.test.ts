import { describe, expect, it } from "vitest";
import { readDcConfig } from "@/features/franchise/config";

const full = {
  PORTAONE_DC_BASE_URL: "https://dc.example:8444/",
  PORTAONE_DC_LOGIN: "DC_LOGIN",
  PORTAONE_DC_PASSWORD: "dc-pass",
  PORTAONE_DC_ACCOUNTS: "linha-a-sip, linha-b-sip,linha-c-sip",
};

describe("readDcConfig", () => {
  it("lê a configuração completa, tirando a barra final da URL e espaços das contas", () => {
    expect(readDcConfig(full)).toEqual({
      ok: true,
      config: {
        baseUrl: "https://dc.example:8444",
        login: "DC_LOGIN",
        password: "dc-pass",
        accounts: ["linha-a-sip", "linha-b-sip", "linha-c-sip"],
      },
    });
  });

  it("aceita vírgula, ponto e vírgula, espaço ou quebra de linha e remove repetidas", () => {
    const r = readDcConfig({ ...full, PORTAONE_DC_ACCOUNTS: "a-sip;b-sip\nc-sip  a-sip,," });
    expect(r.ok && r.config.accounts).toEqual(["a-sip", "b-sip", "c-sip"]);
  });

  it("não derruba o app: lista o que falta (vazio conta como ausente)", () => {
    expect(readDcConfig({})).toEqual({
      ok: false,
      missing: ["PORTAONE_DC_BASE_URL", "PORTAONE_DC_LOGIN", "PORTAONE_DC_PASSWORD", "PORTAONE_DC_ACCOUNTS"],
      invalid: [],
    });
    const r = readDcConfig({ ...full, PORTAONE_DC_PASSWORD: "   ", PORTAONE_DC_ACCOUNTS: " , ; " });
    expect(r).toMatchObject({ ok: false, missing: ["PORTAONE_DC_PASSWORD", "PORTAONE_DC_ACCOUNTS"] });
  });

  it("aponta URL inválida sem tratá-la como ausente", () => {
    expect(readDcConfig({ ...full, PORTAONE_DC_BASE_URL: "isso-nao-e-url" })).toEqual({
      ok: false,
      missing: [],
      invalid: ["PORTAONE_DC_BASE_URL"],
    });
  });

  it("senha alternativa é opcional e entra depois da principal", () => {
    const r = readDcConfig({ ...full, PORTAONE_DC_ALTERNATIVE: " outra-senha " });
    expect(r).toMatchObject({ ok: true, config: { password: "dc-pass", alternativePassword: "outra-senha" } });
  });

  it("sem alternativa (ou igual à principal), só há uma senha", () => {
    expect(readDcConfig(full)).toMatchObject({ ok: true, config: { alternativePassword: undefined } });
    expect(readDcConfig({ ...full, PORTAONE_DC_ALTERNATIVE: "dc-pass" })).toMatchObject({ ok: true, config: { alternativePassword: undefined } });
    expect(readDcConfig({ ...full, PORTAONE_DC_ALTERNATIVE: "   " })).toMatchObject({ ok: true, config: { alternativePassword: undefined } });
  });

  it("alternativa sozinha não basta: a senha principal continua obrigatória", () => {
    const r = readDcConfig({ ...full, PORTAONE_DC_PASSWORD: undefined, PORTAONE_DC_ALTERNATIVE: "x" });
    expect(r).toMatchObject({ ok: false, missing: ["PORTAONE_DC_PASSWORD"] });
  });
});
