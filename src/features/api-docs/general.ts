import type { ApiGeneralSection } from "./types";

/** Seções gerais da página `/docs`: valem para todos os métodos. */
export const GENERAL_SECTIONS: ApiGeneralSection[] = [
  {
    id: "visao-geral",
    title: "Visão geral",
    paragraphs: [
      "A API externa do painel é uma API REST em JSON, pensada para sistemas que precisam consultar dados do painel, como o servidor PBX.",
      "Todas as rotas ficam sob `/api/v1`. Mudanças que não mantêm a compatibilidade ganham uma nova versão (`/api/v2`); campos novos podem ser acrescentados à resposta a qualquer momento, então ignore os campos que você não conhece.",
    ],
  },
  {
    id: "autenticacao",
    title: "Autenticação",
    paragraphs: [
      "Toda chamada precisa de um token no cabeçalho `Authorization`, no formato `Bearer <token>`.",
      "Os tokens são criados e revogados pelos administradores do painel em Configurações → API externa. O texto completo do token aparece uma única vez, na criação: guarde-o em local seguro e use um token por sistema, para poder revogar um sem afetar os outros.",
      "Sem token, com token inválido ou revogado, a resposta é `401`.",
    ],
    code: 'Authorization: Bearer SEU_TOKEN',
  },
  {
    id: "convencoes",
    title: "Convenções",
    paragraphs: [
      "As respostas são JSON (UTF-8). Datas e horas vêm em ISO 8601, em UTC (por exemplo `2026-12-01T15:00:00.000Z`).",
      'Erros vêm com o código HTTP adequado e um corpo `{ "error": "mensagem" }`, em português.',
      "As respostas não devem ser guardadas em cache pelo cliente (`Cache-Control: no-store`). Não há limite de requisições, mas o painel já mantém o dado em cache por um curto período, então consultar com mais frequência do que isso não traz informação nova; cada método diz o seu prazo.",
    ],
  },
];
