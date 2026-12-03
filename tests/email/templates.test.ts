import { describe, expect, it } from "vitest";
import { invoiceEmail } from "@/features/email/templates/invoice";

const input = {
  clientName: "Casa das Chaves",
  periodLabel: "01/10/2026 a 31/10/2026",
  dueDate: "2026-11-07",
  total: "67.500000",
  revision: 1,
  brandTitle: "LigueSemParar",
  signatureLines: ["(11) 4118-3088 · suporte@liguesemparar.com.br", "liguesemparar.com.br"],
  filename: "Conta - Casa das Chaves - 2026-10.pdf",
};

describe("invoiceEmail", () => {
  it("assunto com o cliente e o período; corpo com total, vencimento, período e assinatura", () => {
    const m = invoiceEmail(input);
    expect(m.subject).toBe("Conta de telefonia — Casa das Chaves — 01/10/2026 a 31/10/2026");
    for (const body of [m.text, m.html]) {
      expect(body).toContain("Casa das Chaves");
      expect(body).toContain("01/10/2026 a 31/10/2026");
      expect(body).toContain("R$ 67,50");
      expect(body).toContain("07/11/2026");
      expect(body).toContain("suporte@liguesemparar.com.br");
      expect(body).toContain("LigueSemParar");
    }
    expect(m.text).toContain("Conta - Casa das Chaves - 2026-10.pdf");
  });

  it("sem vencimento (pré-pago) o e-mail não fala em vencimento", () => {
    const m = invoiceEmail({ ...input, dueDate: null });
    expect(m.text).not.toMatch(/vencimento/i);
    expect(m.html).not.toMatch(/vencimento/i);
    expect(m.text).toContain("R$ 67,50");
  });

  it("segunda versão avisa que substitui a anterior e entra no assunto", () => {
    const m = invoiceEmail({ ...input, revision: 2 });
    expect(m.subject).toContain("(versão 2)");
    expect(m.text).toMatch(/substitui|corrigid/i);
  });

  it("escapa HTML de dados do cliente (nada de injeção no e-mail)", () => {
    const m = invoiceEmail({ ...input, clientName: '<script>alert(1)</script> & "Cia"' });
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.html).toContain("&amp;");
    expect(m.text).toContain("<script>alert(1)</script>"); // texto puro não escapa
  });

  it("sem assinatura configurada ainda gera um e-mail válido", () => {
    const m = invoiceEmail({ ...input, brandTitle: "", signatureLines: [] });
    expect(m.html).toContain("<html");
    expect(m.text.length).toBeGreaterThan(50);
  });
});
