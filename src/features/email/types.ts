export type EmailAttachment = { filename: string; content: Buffer; contentType?: string };

/** Mensagem pronta para o provedor. */
export type OutgoingEmail = {
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
  /** Repetir a mesma chave não duplica o envio no provedor. */
  idempotencyKey?: string;
};

/** Provedor de e-mail (Resend em produção; "log" em desenvolvimento). Trocar o provedor = outra implementação. */
export interface EmailSender {
  send(message: OutgoingEmail): Promise<{ id: string }>;
}

export class EmailSendError extends Error {
  readonly statusCode?: number;
  readonly retryable: boolean;
  constructor(message: string, opts: { statusCode?: number; retryable: boolean }) {
    super(message);
    this.name = "EmailSendError";
    this.statusCode = opts.statusCode;
    this.retryable = opts.retryable;
  }
}

export class EmailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailConfigError";
  }
}

/** Remetente, reply-to e (opcional) destinatário de teste que substitui todos os destinos. */
export type EmailConfig = { from: string; replyTo?: string; redirectTo?: string };
