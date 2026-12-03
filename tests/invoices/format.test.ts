import { describe, expect, it } from "vitest";
import { dueLabel, invoiceFilename, invoicePeriodLabel } from "@/features/invoices/format";

describe("formatação da conta", () => {
  it("o período usa o último dia (o fim gravado é exclusivo) em horário de Brasília", () => {
    expect(invoicePeriodLabel(new Date("2026-10-26T03:00:00Z"), new Date("2026-11-26T03:00:00Z"))).toBe("26/10/2026 a 25/11/2026");
    expect(invoicePeriodLabel(new Date("2026-10-01T03:00:00Z"), new Date("2026-11-01T03:00:00Z"))).toBe("01/10/2026 a 31/10/2026");
  });

  it("vencimento AAAA-MM-DD vira DD/MM/AAAA", () => {
    expect(dueLabel("2026-11-07")).toBe("07/11/2026");
  });

  it("conta sem vencimento (pré-pago) aparece como traço", () => {
    expect(dueLabel(null)).toBe("—");
  });

  it("nome do arquivo: mês do início do período (BRT) e versão a partir da 2ª", () => {
    expect(invoiceFilename("Casa das Chaves", new Date("2026-10-01T03:00:00Z"), 1)).toBe("Conta - Casa das Chaves - 2026-10.pdf");
    expect(invoiceFilename("REDE MODELO", new Date("2026-10-26T03:00:00Z"), 2)).toBe("Conta - REDE MODELO - 2026-10 (v2).pdf");
  });
});
