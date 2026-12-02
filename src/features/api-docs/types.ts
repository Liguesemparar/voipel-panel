export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiFieldDoc = { name: string; description: string };

export type ApiParamDoc = {
  name: string;
  in: "query" | "path" | "body" | "header";
  required: boolean;
  description: string;
};

export type ApiCodeDoc = { code: number; description: string };

/** Dica de uso exibida em destaque. `body` aceita `código` entre crases. */
export type ApiNoteDoc = { title: string; body: string };

/**
 * Documentação de UM método da API externa. Cada método novo em `src/app/api/v1/**` precisa de uma destas,
 * registrada em `registry.ts` (um teste falha se faltar). Passo a passo em `docs/api-externa.md`.
 *
 * O repositório é PÚBLICO e `/docs` não exige login: exemplos só com dados fictícios, nunca valores reais.
 */
export type ApiEndpointDoc = {
  /** Âncora da seção na página (`#franchise`); kebab-case e único. */
  id: string;
  method: HttpMethod;
  /** Caminho exato da rota; segmentos dinâmicos como `{id}`. Sempre sob `/api/v1/`. */
  path: string;
  title: string;
  /** Uma frase: o que o método devolve/faz. */
  summary: string;
  /** Parágrafos extras (aceitam `código` entre crases). */
  details?: string[];
  params?: ApiParamDoc[];
  /** Campos da resposta, em grupos (ex.: "Resposta" e "Cada item de `accounts`"). */
  response: { title: string; fields: ApiFieldDoc[] }[];
  /** Códigos HTTP possíveis; inclua sempre o 401 (token). */
  codes: ApiCodeDoc[];
  /** Exemplo de chamada e de resposta para a URL base dada. Use `SEU_TOKEN` e dados fictícios. */
  example: (baseUrl: string) => { request: string; response: string };
  notes?: ApiNoteDoc[];
};

/** Seção geral da página (autenticação, convenções…). */
export type ApiGeneralSection = {
  id: string;
  title: string;
  /** Parágrafos (aceitam `código` entre crases). */
  paragraphs: string[];
  /** Bloco de código opcional. */
  code?: string;
};
