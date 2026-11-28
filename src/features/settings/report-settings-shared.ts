// Constantes e tipos sem dependência de servidor: usados também pelo formulário (client component).

export type ReportSettings = {
  headerTitle: string;
  /** Uma linha por linha de texto. */
  headerText: string;
  footerText: string;
  showLogo: boolean;
};

/** Padrões a partir do site público da LigueSemParar (https://liguesemparar.com.br). */
export const DEFAULT_REPORT_SETTINGS: ReportSettings = {
  headerTitle: "LigueSemParar",
  headerText: "(11) 4118-3088 · suporte@liguesemparar.com.br\nliguesemparar.com.br",
  footerText: "Dúvidas sobre o seu extrato? Fale com o suporte: suporte@liguesemparar.com.br · (11) 4118-3088",
  showLogo: true,
};

export const HEADER_MAX_LINES = 5;
export const HEADER_LINE_MAX = 120;
export const FOOTER_MAX_LINES = 3;
export const FOOTER_LINE_MAX = 160;
export const TITLE_MAX = 80;
