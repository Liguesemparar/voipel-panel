import { describe, expect, it } from "vitest";
import { EmailSendError } from "@/features/email/types";
import { ResendSender } from "@/features/email/senders/resend";

type Call = { url: string; init: RequestInit };
function fakeFetch(res: { status?: number; body?: unknown; throws?: Error }) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (res.throws) throw res.throws;
    return new Response(JSON.stringify(res.body ?? { id: "re_123" }), { status: res.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const msg = {
  from: "LigueSemParar <contas@liguesemparar.com.br>",
  to: ["cliente@empresa.com", "financeiro@empresa.com"],
  replyTo: "suporte@liguesemparar.com.br",
  subject: "Conta de telefonia",
  html: "<p>oi</p>",
  text: "oi",
  idempotencyKey: "email-abc",
  attachments: [{ filename: "Conta.pdf", content: Buffer.from("%PDF-1.3 teste"), contentType: "application/pdf" }],
};

describe("ResendSender", () => {
  it("envia para a API do Resend com Bearer, JSON, chave de idempotência e anexos em base64", async () => {
    const { fn, calls } = fakeFetch({});
    const out = await new ResendSender({ apiKey: "re_SECRETO", fetch: fn }).send(msg);
    expect(out).toEqual({ id: "re_123" });
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_SECRETO");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Idempotency-Key"]).toBe("email-abc");
    expect(calls[0].init.method).toBe("POST");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({
      from: msg.from,
      to: msg.to,
      reply_to: msg.replyTo,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    });
    expect(body.attachments).toEqual([{ filename: "Conta.pdf", content: Buffer.from("%PDF-1.3 teste").toString("base64") }]);
  });

  it("sem reply-to, anexos e idempotência, não envia esses campos", async () => {
    const { fn, calls } = fakeFetch({});
    await new ResendSender({ apiKey: "k", fetch: fn }).send({ from: "a@b.com", to: ["c@d.com"], subject: "s", html: "h", text: "t" });
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).not.toHaveProperty("reply_to");
    expect(body).not.toHaveProperty("attachments");
    expect((calls[0].init.headers as Record<string, string>)["Idempotency-Key"]).toBeUndefined();
  });

  it("erro da API vira EmailSendError com a mensagem do Resend e o status; a chave nunca aparece na mensagem", async () => {
    const { fn } = fakeFetch({ status: 422, body: { statusCode: 422, name: "validation_error", message: "The from domain is not verified. re_SECRETO" } });
    const err = await new ResendSender({ apiKey: "re_SECRETO", fetch: fn }).send(msg).catch((e) => e);
    expect(err).toBeInstanceOf(EmailSendError);
    expect(err.statusCode).toBe(422);
    expect(err.message).toContain("domain is not verified");
    expect(err.message).not.toContain("re_SECRETO");
    expect(err.retryable).toBe(false);
  });

  it("429 e 5xx são marcados como tentáveis de novo", async () => {
    for (const status of [429, 500, 503]) {
      const err = await new ResendSender({ apiKey: "k", fetch: fakeFetch({ status, body: { message: "x" } }).fn }).send(msg).catch((e) => e);
      expect(err.retryable).toBe(true);
    }
  });

  it("falha de rede vira EmailSendError tentável de novo", async () => {
    const err = await new ResendSender({ apiKey: "k", fetch: fakeFetch({ throws: new Error("ECONNRESET") }).fn }).send(msg).catch((e) => e);
    expect(err).toBeInstanceOf(EmailSendError);
    expect(err.retryable).toBe(true);
  });

  it("resposta sem id é tratada como erro", async () => {
    const err = await new ResendSender({ apiKey: "k", fetch: fakeFetch({ body: {} }).fn }).send(msg).catch((e) => e);
    expect(err).toBeInstanceOf(EmailSendError);
  });
});
