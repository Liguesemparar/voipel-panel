import type { ApiEndpointDoc, ApiNoteDoc } from "@/features/api-docs/types";
import { API_FIELDS, API_RESPONSE_CODES, buildApiExample } from "./api-example";

/** Orientação para quem consome a rota (também exibida em Configurações → API externa). */
export const FRANCHISE_DECISION_NOTE: ApiNoteDoc = {
  title: "Como o PBX deve decidir",
  body: "Use `accounts[].exhausted`: `true` significa que a franquia da linha acabou. Se `external` for `false`, o dado é o último salvo e pode estar desatualizado; confira `fetched_at`.",
};

/** Documentação do método `GET /api/v1/franchise` (a página `/docs` e a aba de Configurações usam esta fonte). */
export const franchiseDoc: ApiEndpointDoc = {
  id: "franchise",
  method: "GET",
  path: "/api/v1/franchise",
  title: "Franquia das linhas DC",
  summary: "Devolve a franquia de minutos de cada linha do portal DC: quanto foi usado, quanto resta e se a franquia acabou.",
  details: [
    "O dado é lido direto do PortaOne. Se o portal não responder, a rota devolve a última leitura salva (`external: false`, com a data da leitura em `fetched_at`). A resposta fica em cache por 30 segundos.",
    "Não recebe parâmetros: devolve todas as linhas configuradas, na ordem de configuração.",
  ],
  response: [
    { title: "Resposta", fields: API_FIELDS.filter((f) => f.scope === "resposta") },
    { title: "Cada item de `accounts`", fields: API_FIELDS.filter((f) => f.scope === "linha") },
  ],
  codes: API_RESPONSE_CODES,
  // Exemplo público: SEMPRE linhas fictícias (nunca as do ambiente).
  example: (baseUrl) => {
    const { curl, response } = buildApiExample({ baseUrl, accounts: [] });
    return { request: curl, response };
  },
  notes: [FRANCHISE_DECISION_NOTE],
};
