import type { FranchiseApiBody, FranchiseApiLine } from "./external";

/** Linhas fictícias do exemplo quando o portal DC não está configurado. */
const SAMPLE_ACCOUNTS = ["linha-a-sip", "linha-b-sip", "linha-c-sip"];

/** Valores ilustrativos do exemplo (repetem se houver mais linhas que modelos). */
const SAMPLES = [
  { used: 153.1, limit: 630, level: "ok" },
  { used: 0, limit: 420, level: "ok" },
  { used: 612, limit: 630, level: "critical" },
] as const;

const FETCHED_AT = "2026-12-01T15:00:00.000Z";
const PERIOD_END = "2026-12-31T23:00:00.000Z";

const round1 = (n: number) => Math.round(n * 10) / 10;

function sampleLine(account: string, index: number): FranchiseApiLine {
  const s = SAMPLES[index % SAMPLES.length];
  return {
    account,
    status: "ok",
    external: true,
    fetched_at: FETCHED_AT,
    unit: "minute",
    used: s.used,
    limit: s.limit,
    remaining: round1(Math.max(s.limit - s.used, 0)),
    percent: round1((s.used / s.limit) * 100),
    level: s.level,
    exhausted: false,
    blocks_when_exhausted: true,
    period_end: PERIOD_END,
  };
}

/** URL pública do painel (`BETTER_AUTH_URL`), sem a barra final; sem ela, um marcador para trocar. */
export function apiBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "");
  return url || "https://SEU-PAINEL";
}

/** Exemplo de chamada (`curl`) e de resposta, para a aba "API externa". Os valores da resposta são ilustrativos. */
export function buildApiExample(input: { baseUrl: string; accounts: string[] }): { curl: string; response: string } {
  const accounts = input.accounts.length > 0 ? input.accounts : SAMPLE_ACCOUNTS;
  const body: FranchiseApiBody = { external: true, fetched_at: FETCHED_AT, accounts: accounts.map(sampleLine) };
  return {
    curl: `curl -s -H "Authorization: Bearer SEU_TOKEN" ${input.baseUrl.replace(/\/+$/, "")}/api/v1/franchise`,
    response: JSON.stringify(body, null, 2),
  };
}

export type ApiField = { name: string; scope: "resposta" | "linha"; description: string };

/** Referência dos campos da resposta (a aba mostra esta lista). */
export const API_FIELDS: ApiField[] = [
  { name: "external", scope: "resposta", description: "true quando TODAS as linhas foram lidas do PortaOne; false se alguma veio do dado salvo localmente." },
  { name: "fetched_at", scope: "resposta", description: "Quando a leitura mais antiga da resposta foi feita no portal (ISO 8601, UTC)." },
  { name: "accounts", scope: "resposta", description: "Uma entrada por linha configurada, na ordem de configuração." },
  { name: "account", scope: "linha", description: "Nome da linha." },
  {
    name: "status",
    scope: "linha",
    description: "ok; no-franchise (a linha não tem franquia de voz); not-found (a linha não existe no portal); unavailable (sem dado nem fallback). Só “ok” traz os números abaixo.",
  },
  {
    name: "external",
    scope: "linha",
    description: "true = lido do PortaOne (agora ou há até 30 s); false = dado salvo localmente, possivelmente antigo: veja fetched_at.",
  },
  { name: "fetched_at", scope: "linha", description: "Quando esta linha foi lida do portal (ISO 8601, UTC); null se não há dado." },
  { name: "unit", scope: "linha", description: "Unidade da franquia (minute)." },
  { name: "used", scope: "linha", description: "Consumido no período atual." },
  { name: "limit", scope: "linha", description: "Total da franquia." },
  { name: "remaining", scope: "linha", description: "O que resta; 0 se a franquia esgotou." },
  { name: "percent", scope: "linha", description: "Consumido em %, com 1 casa decimal; passa de 100 se a franquia estourou." },
  { name: "level", scope: "linha", description: "ok; warning (a partir de 80%); critical (a partir de 95%); exhausted (100% ou mais)." },
  { name: "exhausted", scope: "linha", description: "true quando a franquia acabou. É o campo para decidir (quando external for false, confira fetched_at)." },
  { name: "blocks_when_exhausted", scope: "linha", description: "true se o plano bloqueia a linha ao esgotar a franquia." },
  { name: "period_end", scope: "linha", description: "Quando o contador zera (ISO 8601, UTC); null se desconhecido." },
];

export const API_RESPONSE_CODES: { code: number; description: string }[] = [
  { code: 200, description: "Corpo com a franquia das linhas. Parte dele pode ser dado salvo localmente (external: false)." },
  { code: 401, description: "Token ausente, inválido ou revogado." },
  { code: 503, description: "Portal DC não configurado, ou sem nenhum dado disponível (nem salvo localmente)." },
];
