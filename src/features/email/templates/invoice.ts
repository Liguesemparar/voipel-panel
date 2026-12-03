import { dueLabel } from "@/features/invoices/format";
import { formatBRL } from "@/lib/money";
import { escapeHtml, layoutHtml } from "./layout";

export type InvoiceEmailInput = {
  clientName: string;
  periodLabel: string;
  /** 'YYYY-MM-DD'; null em conta de pré-pago (sem vencimento). */
  dueDate: string | null;
  /** Total da conta, como string numérica (ex.: "67.500000"). */
  total: string;
  revision: number;
  brandTitle: string;
  signatureLines: string[];
  /** Nome do PDF anexado. */
  filename: string;
};

/** E-mail que acompanha o PDF da conta mensal. Texto e HTML (clientes de e-mail variam). */
export function invoiceEmail(i: InvoiceEmailInput): { subject: string; html: string; text: string } {
  const subject = `Conta de telefonia — ${i.clientName} — ${i.periodLabel}${i.revision > 1 ? ` (versão ${i.revision})` : ""}`;
  const total = formatBRL(i.total);
  const due = i.dueDate ? dueLabel(i.dueDate) : null;
  const replaces = "Esta é a versão corrigida da conta e substitui a enviada anteriormente.";

  const text = [
    `Olá, ${i.clientName}.`,
    "",
    `Segue em anexo a sua conta de telefonia referente ao período de ${i.periodLabel}.`,
    ...(i.revision > 1 ? ["", replaces] : []),
    "",
    `Total: ${total}`,
    ...(due ? [`Vencimento: ${due}`] : []),
    `Arquivo anexo: ${i.filename}`,
    "",
    "Em caso de dúvidas, é só responder este e-mail.",
    "",
    ...[i.brandTitle, ...i.signatureLines].filter(Boolean),
  ].join("\n");

  const bodyHtml = `
<p style="margin:0 0 12px">Olá, <b>${escapeHtml(i.clientName)}</b>.</p>
<p style="margin:0 0 12px">Segue em anexo a sua conta de telefonia referente ao período de <b>${escapeHtml(i.periodLabel)}</b>.</p>
${i.revision > 1 ? `<p style="margin:0 0 12px;padding:10px 12px;background:#fffbeb;border-radius:6px;color:#92400e">${escapeHtml(replaces)}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0;border:1px solid #e5e7eb;border-radius:6px;width:100%">
  <tr><td style="padding:10px 14px;color:#6b7280">Total</td><td style="padding:10px 14px;text-align:right;font-weight:bold">${escapeHtml(total)}</td></tr>
${due ? `  <tr><td style="padding:10px 14px;color:#6b7280;border-top:1px solid #e5e7eb">Vencimento</td><td style="padding:10px 14px;text-align:right;font-weight:bold;border-top:1px solid #e5e7eb">${escapeHtml(due)}</td></tr>\n` : ""}
</table>
<p style="margin:0 0 12px;color:#6b7280;font-size:13px">Arquivo anexo: ${escapeHtml(i.filename)}</p>
<p style="margin:0">Em caso de dúvidas, é só responder este e-mail.</p>`;

  return { subject, text, html: layoutHtml({ title: subject, brandTitle: i.brandTitle, bodyHtml, signatureLines: i.signatureLines }) };
}
