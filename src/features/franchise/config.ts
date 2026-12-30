export type DcConfig = {
  baseUrl: string;
  login: string;
  password: string;
  /** Segunda senha do mesmo login (`PORTAONE_DC_ALTERNATIVE`): a senha do portal é trocada de tempos em tempos, alternando entre duas. */
  alternativePassword?: string;
  /** Ids das contas (ex.: "linha-a-sip") cuja franquia aparece na home. */
  accounts: string[];
};

export type DcConfigResult = { ok: true; config: DcConfig } | { ok: false; missing: string[]; invalid: string[] };

type Env = Record<string, string | undefined>;

const clean = (v: string | undefined) => v?.trim() ?? "";

/**
 * Configuração do portal DC (só para o indicador de franquia da home). Diferente de `getEnv()`, NÃO lança:
 * o recurso é opcional, então variáveis ausentes só fazem o widget avisar o que falta em vez de derrubar o app.
 * As contas ficam em variável (e não no código) porque o repositório é público.
 */
export function readDcConfig(env: Env = process.env): DcConfigResult {
  const baseUrl = clean(env.PORTAONE_DC_BASE_URL);
  const login = clean(env.PORTAONE_DC_LOGIN);
  const password = clean(env.PORTAONE_DC_PASSWORD);
  const alternative = clean(env.PORTAONE_DC_ALTERNATIVE);
  const accounts = [...new Set(clean(env.PORTAONE_DC_ACCOUNTS).split(/[\s,;]+/).filter(Boolean))];

  const missing = [
    !baseUrl && "PORTAONE_DC_BASE_URL",
    !login && "PORTAONE_DC_LOGIN",
    !password && "PORTAONE_DC_PASSWORD",
    accounts.length === 0 && "PORTAONE_DC_ACCOUNTS",
  ].filter((v): v is string => typeof v === "string");

  const invalid = baseUrl && !URL.canParse(baseUrl) ? ["PORTAONE_DC_BASE_URL"] : [];

  if (missing.length > 0 || invalid.length > 0) return { ok: false, missing, invalid };
  return { ok: true, config: {
      baseUrl: baseUrl.replace(/\/+$/, ""),
      login,
      password,
      alternativePassword: alternative && alternative !== password ? alternative : undefined,
      accounts,
    },
  };
}
