import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PendingInvoicesCard } from "@/app/(app)/dashboard/pending-invoices-widget";
import type { PendingReviewRow } from "@/features/invoices/delivery";

// O diálogo é um componente de cliente que depende de server actions; aqui só interessa como o widget o usa.
vi.mock("@/app/(app)/invoices/review-invoice-dialog", async () => {
  const React = await import("react");
  return {
    ReviewInvoiceDialog: (p: { clientName: string; triggerVariant?: string }) =>
      React.createElement("button", { "data-review": p.clientName, "data-variant": p.triggerVariant }, "Revisar"),
  };
});

const row = (over: Partial<PendingReviewRow> = {}): PendingReviewRow => ({
  id: "inv-1",
  clientId: "c-1",
  periodStart: new Date("2026-10-26T03:00:00Z"),
  periodEnd: new Date("2026-11-26T03:00:00Z"),
  dueDate: "2026-12-05",
  revision: 1,
  trigger: "cron",
  totals: { total: "123.45" },
  storageKey: "k",
  sizeBytes: 1,
  generatedBy: null,
  generatedAt: new Date("2026-11-26T12:00:00Z"),
  sendStatus: "pending",
  sendClaimedAt: null,
  reviewedAt: null,
  reviewedBy: null,
  sentAt: null,
  emailMessageId: null,
  clientName: "Cliente Exemplo",
  clientEmail: "contato@exemplo.com",
  billingType: "prepaid",
  ...over,
});

const classOf = (html: string, slot: string) => html.match(new RegExp(`data-slot="${slot}"[^>]*?class="([^"]*)"`))?.[1] ?? "";

describe("PendingInvoicesCard", () => {
  it("não renderiza nada quando não há contas aguardando revisão", () => {
    expect(renderToStaticMarkup(<PendingInvoicesCard rows={[]} />)).toBe("");
  });

  it("mostra o título, a contagem e uma linha por conta pendente", () => {
    const html = renderToStaticMarkup(<PendingInvoicesCard rows={[row({ id: "a", clientName: "Cliente A" }), row({ id: "b", clientName: "Cliente B" })]} />);
    expect(html).toContain("Contas aguardando revisão");
    expect(html).toContain("Cliente A");
    expect(html).toContain("Cliente B");
    expect(html.match(/data-review=/g)).toHaveLength(2);
  });

  it("é um destaque de cores invertidas: fundo primary e texto claro (sem o fundo branco do card)", () => {
    const cls = classOf(renderToStaticMarkup(<PendingInvoicesCard rows={[row()]} />), "card");
    expect(cls).toMatch(/(^|\s)bg-primary(\s|$)/);
    expect(cls).toMatch(/(^|\s)text-primary-foreground(\s|$)/);
    expect(cls).not.toMatch(/(^|\s)bg-card(\s|$)/);
    expect(cls).not.toMatch(/(^|\s)text-card-foreground(\s|$)/);
  });

  it("mantém legível sobre o fundo escuro: selo de contagem invertido e botão que não é da cor do fundo", () => {
    const html = renderToStaticMarkup(<PendingInvoicesCard rows={[row()]} />);
    const badge = classOf(html, "badge");
    expect(badge).toMatch(/(^|\s)bg-primary-foreground(\s|$)/);
    expect(badge).toMatch(/(^|\s)text-primary(\s|$)/);
    expect(html).toContain('data-variant="secondary"'); // o padrão (default) é bg-primary e sumiria no fundo
    expect(classOf(html, "card-description")).toMatch(/text-primary-foreground/);
  });

  it("continua avisando quando o cliente não tem e-mail", () => {
    const html = renderToStaticMarkup(<PendingInvoicesCard rows={[row({ clientEmail: null })]} />);
    expect(html).toContain("sem e-mail");
    expect(renderToStaticMarkup(<PendingInvoicesCard rows={[row()]} />)).not.toContain("sem e-mail");
  });

  it("mantém a coluna de ação fixa à direita, para o botão Revisar não sumir em telas estreitas", () => {
    const html = renderToStaticMarkup(<PendingInvoicesCard rows={[row()]} />);
    const cell = html.match(/<td[^>]*class="([^"]*)"[^>]*><div class="flex justify-end">/)?.[1] ?? "";
    expect(cell).toMatch(/(^|\s)sticky(\s|$)/);
    expect(cell).toMatch(/(^|\s)right-0(\s|$)/);
    expect(cell).toMatch(/(^|\s)bg-primary(\s|$)/); // opaca, para o conteúdo que rola passar por baixo sem aparecer
    const head = html.match(/<th[^>]*class="([^"]*)"[^>]*>Ação<\/th>/)?.[1] ?? "";
    expect(head).toMatch(/(^|\s)sticky(\s|$)/);
  });
});
