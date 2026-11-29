import { randomUUID } from "node:crypto";
import type { EmailSender, OutgoingEmail } from "../types";

/** Envio SIMULADO (desenvolvimento/testes): não sai e-mail nenhum; só registra no log do servidor. */
export class LogSender implements EmailSender {
  async send(m: OutgoingEmail): Promise<{ id: string }> {
    console.info(`[email:simulado] para=${m.to.join(",")} assunto="${m.subject}" anexos=${m.attachments?.map((a) => a.filename).join(",") ?? "-"}`);
    return { id: `log-${randomUUID()}` };
  }
}
