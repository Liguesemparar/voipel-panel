import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { emailMessages } from "@/db/schema";
import { sendEmail, EmailValidationError } from "@/features/email/engine";
import { EmailSendError, type EmailSender, type OutgoingEmail } from "@/features/email/types";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const config = { from: "LigueSemParar <contas@liguesemparar.com.br>", replyTo: "suporte@liguesemparar.com.br" };

function sender(over: Partial<EmailSender> = {}) {
  const sent: OutgoingEmail[] = [];
  const s: EmailSender = {
    async send(m) {
      sent.push(m);
      return { id: "prov_1" };
    },
    ...over,
  };
  return { s, sent };
}

const base = { to: "cliente@empresa.com", subject: "Conta de telefonia", html: "<p>Olá</p>", text: "Olá", template: "invoice" };

describe("sendEmail", () => {
  it("envia com remetente/reply-to da configuração e registra o envio (status 'sent', id do provedor, referência)", async () => {
    const { s, sent } = sender();
    const row = await sendEmail({ db: t.db, sender: s, config }, { ...base, related: { type: "invoice", id: "inv-1" }, createdBy: "u1" });
    expect(sent[0]).toMatchObject({ from: config.from, to: ["cliente@empresa.com"], replyTo: config.replyTo, subject: "Conta de telefonia" });
    expect(row).toMatchObject({ status: "sent", providerId: "prov_1", template: "invoice", relatedType: "invoice", relatedId: "inv-1", createdBy: "u1", redirected: false });
    expect(row.sentAt).toBeInstanceOf(Date);
    expect(row.toAddresses).toEqual(["cliente@empresa.com"]);
  });

  it("aceita vários destinatários e normaliza (apara espaços, minúsculas, sem repetidos)", async () => {
    const { s, sent } = sender();
    await sendEmail({ db: t.db, sender: s, config }, { ...base, to: [" A@x.com ", "b@x.com", "a@x.com"] });
    expect(sent[0].to).toEqual(["a@x.com", "b@x.com"]);
  });

  it("anexos seguem para o provedor e só os NOMES ficam no registro", async () => {
    const { s, sent } = sender();
    const row = await sendEmail({ db: t.db, sender: s, config }, { ...base, attachments: [{ filename: "Conta.pdf", content: Buffer.from("%PDF") }] });
    expect(sent[0].attachments![0].content.toString()).toBe("%PDF");
    expect(row.attachmentNames).toEqual(["Conta.pdf"]);
  });

  it("usa o id do registro como chave de idempotência (repetir a mesma tentativa não duplica no provedor)", async () => {
    const { s, sent } = sender();
    const row = await sendEmail({ db: t.db, sender: s, config }, base);
    expect(sent[0].idempotencyKey).toBe(`email-${row.id}`);
  });

  it("falha do provedor: registra 'failed' com o erro e relança EmailSendError", async () => {
    const { s } = sender({
      async send() {
        throw new EmailSendError("domínio não verificado", { statusCode: 422, retryable: false });
      },
    });
    const err = await sendEmail({ db: t.db, sender: s, config }, base).catch((e) => e);
    expect(err).toBeInstanceOf(EmailSendError);
    const [row] = await t.db.select().from(emailMessages);
    expect(row).toMatchObject({ status: "failed", providerId: null });
    expect(row.error).toContain("domínio não verificado");
  });

  it("destinatário de teste (redirect): troca o destino, marca [TESTE] e informa o original; o registro guarda os dois", async () => {
    const { s, sent } = sender();
    const row = await sendEmail({ db: t.db, sender: s, config: { ...config, redirectTo: "qa@meu.com" } }, base);
    expect(sent[0].to).toEqual(["qa@meu.com"]);
    expect(sent[0].subject).toBe("[TESTE] Conta de telefonia");
    expect(sent[0].text).toContain("cliente@empresa.com");
    expect(sent[0].html).toContain("cliente@empresa.com");
    expect(row).toMatchObject({ redirected: true });
    expect(row.toAddresses).toEqual(["cliente@empresa.com"]);
    expect(row.actualTo).toEqual(["qa@meu.com"]);
  });

  it.each([
    [{ to: [] }, /destinat/i],
    [{ to: "não-é-email" }, /inválido/i],
    [{ subject: "   " }, /assunto/i],
    [{ html: "" }, /conteúdo/i],
  ])("validação: %j é recusado ANTES de qualquer envio ou registro", async (over, msg) => {
    const { s, sent } = sender();
    await expect(sendEmail({ db: t.db, sender: s, config }, { ...base, ...over })).rejects.toThrow(msg);
    await expect(sendEmail({ db: t.db, sender: s, config }, { ...base, ...over })).rejects.toBeInstanceOf(EmailValidationError);
    expect(sent).toHaveLength(0);
    expect(await t.db.select().from(emailMessages)).toHaveLength(0);
  });

  it("o registro nasce 'sending' antes do envio (visível se a função morrer no meio)", async () => {
    let statusDuringSend = "";
    const { s } = sender({
      async send() {
        const [r] = await t.db.select().from(emailMessages);
        statusDuringSend = r.status;
        return { id: "p" };
      },
    });
    await sendEmail({ db: t.db, sender: s, config }, base);
    expect(statusDuringSend).toBe("sending");
    expect((await t.db.select().from(emailMessages).where(eq(emailMessages.status, "sent")))).toHaveLength(1);
  });
});
