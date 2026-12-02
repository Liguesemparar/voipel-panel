# API externa: criar e documentar métodos

A API externa (`/api/v1/*`) é consumida por sistemas de fora do painel (hoje, o servidor PBX). A documentação de uso fica numa página **pública** (`/docs`, sem login), gerada a partir de um **registro** no código: método novo sem documentação **quebra os testes**.

| O quê | Onde |
|---|---|
| Rotas | `src/app/api/v1/<recurso>/route.ts` |
| Documentação de cada método | `src/features/<área>/api-doc.ts` (exporta um `ApiEndpointDoc`) |
| Registro de todos os métodos | `src/features/api-docs/registry.ts` (`API_ENDPOINTS`) |
| Seções gerais (autenticação, convenções) | `src/features/api-docs/general.ts` |
| Tipos da documentação | `src/features/api-docs/types.ts` |
| Página pública | `src/app/docs/` (renderiza o registro) |
| Tokens (criar/revogar) | Configurações → API externa (só administradores); código em `src/features/api-tokens/` |
| Garantia de cobertura | `tests/api-docs/` |

Modelo completo para copiar: o método `GET /api/v1/franchise` (`src/app/api/v1/franchise/route.ts` e `src/features/franchise/api-doc.ts`).

## Checklist para um método novo

1. **Crie a rota** em `src/app/api/v1/<recurso>/route.ts`.
   - Autentique pelo token, como em `franchise/route.ts`: `parseBearer(req.headers.get("authorization"))` + `verifyApiToken(getDb(), token)`; sem token válido, `401` com `{ error: "Token inválido ou ausente." }` e `WWW-Authenticate: Bearer`.
   - `export const dynamic = "force-dynamic"` e `Cache-Control: no-store` nas respostas.
   - Erros sempre como `{ error: "mensagem em português" }` com o código HTTP certo (`400` entrada inválida, `404` não encontrado, `503` dependência fora do ar…).
   - Não coloque a rota fora de `/api/v1`: o `proxy.ts` só libera `api/v1/` da exigência de login (a rota se autentica sozinha, pelo token). Outras rotas `/api/*` exigem sessão do painel.
2. **Documente**: crie `src/features/<área>/api-doc.ts` exportando um `ApiEndpointDoc` (campos em `src/features/api-docs/types.ts`):
   ```ts
   export const clientsDoc: ApiEndpointDoc = {
     id: "clients",                       // âncora da página (#clients), kebab-case e único
     method: "GET",
     path: "/api/v1/clients",             // exatamente o caminho da rota; segmento dinâmico como {id}
     title: "Clientes",
     summary: "Lista os clientes cadastrados.",
     params: [{ name: "page", in: "query", required: false, description: "Página (começa em 1)." }],
     response: [{ title: "Resposta", fields: [{ name: "clients", description: "Lista de clientes." }] }],
     codes: [{ code: 200, description: "Lista de clientes." }, { code: 401, description: "Token ausente, inválido ou revogado." }],
     example: (baseUrl) => ({
       request: `curl -s -H "Authorization: Bearer SEU_TOKEN" ${baseUrl}/api/v1/clients`,
       response: JSON.stringify({ clients: [{ id: "c1", name: "Cliente Exemplo" }] }, null, 2),
     }),
   };
   ```
   Textos aceitam `código` entre crases. Métodos que não são `GET` precisam de `-X POST` (etc.) na chamada de exemplo.
3. **Registre** em `src/features/api-docs/registry.ts` (acrescente ao array `API_ENDPOINTS`).
4. **Teste a rota** (`tests/api/…`): 401 sem token, token malformado/revogado, o caminho feliz e os erros. Use `tests/api/franchise-route.test.ts` como modelo.
5. **Confira**: `npx vitest run tests/api-docs tests/docs` e abra `/docs` para ver a seção nova.
6. Se o método exigir variáveis de ambiente, tabelas novas ou passos de deploy, documente em `docs/deploy.md` (§12). A migration é aplicada sozinha pelo deploy de produção (`vercel-build`, ver `docs/deploy.md` §1), antes de o código novo entrar no ar: escreva-a compatível com o código que está em produção (só criar tabelas/colunas).

## Como a documentação é garantida

`tests/api-docs/coverage.test.ts` varre `src/app/api/v1/**/route.ts`, lê os métodos HTTP exportados (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) e compara com o registro:

- rota **sem** documentação → o teste falha dizendo qual método e caminho faltam;
- documentação de rota que **não existe mais** → também falha (a página nunca descreve o que não existe).

`tests/api-docs/registry.test.ts` confere o mínimo de cada método: id único, `401` documentado, descrição de todos os campos e códigos, exemplo coerente (chamada com o caminho certo e resposta em JSON válido).

## Regras

- **O repositório é público e `/docs` não exige login.** Exemplos, testes e textos usam só dados **fictícios** (`linha-a-sip`, `Cliente Exemplo`, `SEU_TOKEN`). Nunca use nomes, linhas, hosts ou tokens reais, nem leia variáveis de ambiente para montar exemplos públicos (o teste do registro falha se as linhas reais do ambiente aparecerem nos exemplos).
- **Compatibilidade:** dentro de `/api/v1` só se acrescentam campos; remover/renomear campo ou mudar o significado exige uma nova versão (`/api/v2`) mantendo a antiga. Quem consome deve ignorar campos desconhecidos (já dito em `/docs`).
- **Tokens:** a aba Configurações → API externa gera um token por sistema; o texto completo aparece uma única vez e o banco guarda só o hash. Não há escopos por token: todo token vale para todos os métodos da API.
- **Datas** em ISO 8601 UTC; **números** como números JSON (não texto); nomes de campo em `snake_case`.
