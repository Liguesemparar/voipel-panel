import { periodStartingIn } from "@/lib/time";
import type { CallRow, ReportBranding, ReportData, ReportLocation } from "./types";

const call = (i: number, amount: string, description: string): CallRow => ({
  connectTime: new Date(Date.UTC(2026, 9, 5, 12) + i * 3_600_000),
  accountId: "55000000000490",
  cli: "2155550161",
  cld: i % 2 ? "5521987654321" : "552133334444",
  description,
  seconds: 60 + i * 7,
  amount,
});

/** Conta fictícia, só para pré-visualizar o cabeçalho e o rodapé configurados. */
export function sampleReportData(branding: ReportBranding): ReportData {
  const outgoing = Array.from({ length: 8 }, (_, i) =>
    call(i, i % 2 ? "0.290000" : "0.070000", i % 2 ? "2_BR-21_Outras-Cell" : "1_BR-21_RJO_OI-Fixed"),
  );
  const loc = (name: string, iCustomer: number, balance: string | null): ReportLocation => ({
    name,
    iCustomer,
    balance,
    outgoing,
    incoming: [{ ...call(1, "0", "DID_EXEMPLO"), accountId: "552155550161", cld: "552155550161" }],
    adjustments: [{ at: new Date("2026-10-03T18:49:00Z"), label: "2 LINHAS C/5 CANAIS - 09/2026", amount: "58.000000" }],
    credits: [{ at: new Date("2026-10-03T18:50:00Z"), label: "Crédito manual", amount: "-80.000000" }],
    totals: { calls: "1.440000", adjustments: "58.000000", subtotal: "59.440000" },
  });
  return {
    client: { name: "Cliente de Exemplo", billingType: "prepaid" },
    period: periodStartingIn(2026, 10, 1),
    dueDate: null, // exemplo pré-pago: sem vencimento
    generatedAt: new Date("2026-11-05T12:00:00Z"),
    locations: [loc("Matriz", 1, "75.840000"), loc("Filial Centro", 2, null)],
    totals: { calls: "2.880000", adjustments: "116.000000", total: "118.880000", credits: "-160.000000" },
    branding,
    unclassified: { count: 0, total: "0.000000" },
  };
}
