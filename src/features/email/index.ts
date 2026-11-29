import { z } from "zod";
import { LogSender } from "./senders/log";
import { ResendSender } from "./senders/resend";
import { EmailConfigError, type EmailConfig, type EmailSender } from "./types";

export * from "./types";
export { sendEmail, EmailValidationError } from "./engine";

type Env = Record<string, string | undefined>;
const emailOk = (v: string) => z.string().email().safeParse(v).success;
/** Extrai o endereço de "Nome <a@b.com>" ou "a@b.com". */
const addressOf = (v: string) => /<([^>]+)>\s*$/.exec(v)?.[1] ?? v;

/**
 * Configuração de e-mail a partir do ambiente:
 * - EMAIL_FROM: remetente (de um domínio verificado no Resend), ex.: "LigueSemParar <contas@liguesemparar.com.br>"
 * - EMAIL_REPLY_TO: opcional
 * - EMAIL_REDIRECT_TO: opcional; se definido, TODOS os e-mails vão para este endereço (modo de teste)
 * - EMAIL_TRANSPORT=log: envio simulado, sem sair e-mail
 */
export function getEmailConfig(env: Env = process.env): EmailConfig {
  const simulated = env.EMAIL_TRANSPORT === "log";
  const from = env.EMAIL_FROM?.trim() || (simulated ? "Voipel <no-reply@localhost.invalid>" : "");
  if (!from) throw new EmailConfigError("Defina EMAIL_FROM com um remetente de um domínio verificado no Resend (ex.: LigueSemParar <contas@liguesemparar.com.br>).");
  if (!emailOk(addressOf(from))) throw new EmailConfigError(`EMAIL_FROM inválido: "${from}".`);
  const redirectTo = env.EMAIL_REDIRECT_TO?.trim() || undefined;
  if (redirectTo && !emailOk(redirectTo)) throw new EmailConfigError(`EMAIL_REDIRECT_TO inválido: "${redirectTo}".`);
  const replyTo = env.EMAIL_REPLY_TO?.trim() || undefined;
  return { from, ...(replyTo ? { replyTo } : {}), ...(redirectTo ? { redirectTo } : {}) };
}

export function getEmailSender(env: Env = process.env): EmailSender {
  if (env.EMAIL_TRANSPORT === "log") return new LogSender();
  if (!env.RESEND_API_KEY) throw new EmailConfigError("RESEND_API_KEY não configurada (ou use EMAIL_TRANSPORT=log para simular o envio em desenvolvimento).");
  return new ResendSender({ apiKey: env.RESEND_API_KEY });
}
