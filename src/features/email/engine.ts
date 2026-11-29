import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { emailMessages } from "@/db/schema";
import type { EmailAttachment, EmailConfig, EmailSender } from "./types";
import { escapeHtml } from "./templates/layout";

export class EmailValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailValidationError";
  }
}

export type EmailInput = {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  /** Tipo de mensagem, para auditoria (ex.: 'invoice'). */
  template: string;
  attachments?: EmailAttachment[];
  /** Entidade de origem (ex.: { type: 'invoice', id }), para consultar o histórico depois. */
  related?: { type: string; id: string };
  createdBy?: string | null;
};

export type EmailDeps = { db: Db; sender: EmailSender; config: EmailConfig };
export type EmailMessage = typeof emailMessages.$inferSelect;

const address = z.string().email();

/**
 * Motor de e-mail reaproveitável: valida, aplica o modo de teste (redirect), registra o envio, chama o provedor
 * e atualiza o registro. Usado pelas contas hoje e por qualquer outro e-mail amanhã.
 */
export async function sendEmail(deps: EmailDeps, input: EmailInput): Promise<EmailMessage> {
  const { db, sender, config } = deps;

  const requested = [...new Set((Array.isArray(input.to) ? input.to : [input.to]).map((a) => a.trim().toLowerCase()).filter(Boolean))];
  if (requested.length === 0) throw new EmailValidationError("Informe ao menos um destinatário.");
  for (const a of requested) if (!address.safeParse(a).success) throw new EmailValidationError(`Destinatário inválido: ${a}`);
  const subject = input.subject.trim();
  if (!subject) throw new EmailValidationError("Informe o assunto.");
  if (!input.html.trim() || !input.text.trim()) throw new EmailValidationError("Informe o conteúdo (HTML e texto).");

  let actualTo = requested;
  let finalSubject = subject;
  let html = input.html;
  let text = input.text;
  const redirected = Boolean(config.redirectTo);
  if (config.redirectTo) {
    // Modo de teste: nada chega ao destinatário real; o original aparece no topo da mensagem.
    actualTo = [config.redirectTo.toLowerCase()];
    finalSubject = `[TESTE] ${subject}`;
    text = `[TESTE] Este e-mail seria enviado para: ${requested.join(", ")}\n\n${text}`;
    html = `<div style="background:#fff7ed;border:1px solid #fdba74;color:#9a3412;padding:10px 14px;margin:0 0 12px;font:13px Arial,sans-serif">[TESTE] Este e-mail seria enviado para: <b>${escapeHtml(requested.join(", "))}</b></div>${html}`;
  }

  const [row] = await db
    .insert(emailMessages)
    .values({
      template: input.template,
      toAddresses: requested,
      actualTo,
      redirected,
      subject: finalSubject,
      bodyText: text,
      attachmentNames: (input.attachments ?? []).map((a) => a.filename),
      status: "sending",
      relatedType: input.related?.type ?? null,
      relatedId: input.related?.id ?? null,
      createdBy: input.createdBy ?? null,
    })
    .returning();

  try {
    const { id } = await sender.send({
      from: config.from,
      to: actualTo,
      replyTo: config.replyTo,
      subject: finalSubject,
      html,
      text,
      attachments: input.attachments,
      idempotencyKey: `email-${row.id}`,
    });
    const [sent] = await db.update(emailMessages).set({ status: "sent", providerId: id, sentAt: new Date() }).where(eq(emailMessages.id, row.id)).returning();
    return sent;
  } catch (e) {
    await db.update(emailMessages).set({ status: "failed", error: (e as Error).message }).where(eq(emailMessages.id, row.id));
    throw e;
  }
}
