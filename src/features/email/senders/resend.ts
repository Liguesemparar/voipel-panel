import { EmailSendError, type EmailSender, type OutgoingEmail } from "../types";

type Options = { apiKey: string; fetch?: typeof fetch };

/** Envio pela API HTTP do Resend (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendSender implements EmailSender {
  private readonly apiKey: string;
  private readonly doFetch: typeof fetch;

  constructor(opts: Options) {
    this.apiKey = opts.apiKey;
    this.doFetch = opts.fetch ?? fetch;
  }

  private redact(text: string) {
    return text.split(this.apiKey).join("***");
  }

  async send(m: OutgoingEmail): Promise<{ id: string }> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" };
    if (m.idempotencyKey) headers["Idempotency-Key"] = m.idempotencyKey;

    const payload: Record<string, unknown> = { from: m.from, to: m.to, subject: m.subject, html: m.html, text: m.text };
    if (m.replyTo) payload.reply_to = m.replyTo;
    if (m.attachments?.length) {
      payload.attachments = m.attachments.map((a) => ({ filename: a.filename, content: a.content.toString("base64") }));
    }

    let res: Response;
    try {
      res = await this.doFetch("https://api.resend.com/emails", { method: "POST", headers, body: JSON.stringify(payload) });
    } catch (e) {
      throw new EmailSendError(this.redact(`Falha de rede ao chamar o Resend: ${(e as Error).message}`), { retryable: true });
    }

    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500;
      throw new EmailSendError(this.redact(body.message ?? `Resend respondeu HTTP ${res.status}`), { statusCode: res.status, retryable });
    }
    if (!body.id) throw new EmailSendError("Resposta inesperada do Resend (sem id)", { statusCode: res.status, retryable: false });
    return { id: body.id };
  }
}
