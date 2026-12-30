import { franchise2Doc, franchiseDoc } from "@/features/franchise/api-doc";
import type { ApiEndpointDoc } from "./types";

export { GENERAL_SECTIONS } from "./general";
export type { ApiEndpointDoc } from "./types";

/**
 * Todos os métodos da API externa documentados na página `/docs`.
 *
 * Criou uma rota em `src/app/api/v1/**`? Documente-a (`src/features/<área>/api-doc.ts`) e acrescente aqui:
 * `tests/api-docs/coverage.test.ts` falha enquanto houver rota sem documentação. Passo a passo em `docs/api-externa.md`.
 */
export const API_ENDPOINTS: ApiEndpointDoc[] = [franchiseDoc, franchise2Doc];
