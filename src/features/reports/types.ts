import type { BillingType } from "@/features/clients/billing";
import type { Period } from "@/lib/time";

export type CallRow = {
  connectTime: Date;
  accountId: string | null;
  cli: string | null;
  cld: string | null;
  description: string | null;
  seconds: number;
  amount: string;
};

export type MoneyRow = { at: Date; label: string; amount: string };

export type ReportLocation = {
  name: string;
  iCustomer: number;
  /** Saldo disponível (−balance) — só pré-pagos; `null` caso contrário. */
  balance: string | null;
  outgoing: CallRow[];
  incoming: CallRow[];
  adjustments: MoneyRow[];
  credits: MoneyRow[];
  totals: { calls: string; adjustments: string; subtotal: string };
};

/** Cabeçalho e rodapé configuráveis do PDF. */
export type ReportBranding = {
  title: string;
  headerLines: string[];
  footerLines: string[];
  showLogo: boolean;
};

export type ReportData = {
  client: { name: string; billingType: BillingType };
  period: Period;
  /** 'YYYY-MM-DD'; null em conta de pré-pago (os créditos já foram pagos, não há vencimento). */
  dueDate: string | null;
  generatedAt: Date;
  locations: ReportLocation[];
  totals: { calls: string; adjustments: string; total: string; credits: string };
  branding: ReportBranding;
  /** Lançamentos de tipo desconhecido (valor ≠ 0) no período: não entram no total e são sinalizados. */
  unclassified: { count: number; total: string };
};
