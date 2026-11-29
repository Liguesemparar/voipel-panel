import { describe, expect, it } from "vitest";
import { getEmailConfig, getEmailSender } from "@/features/email";
import { LogSender } from "@/features/email/senders/log";
import { ResendSender } from "@/features/email/senders/resend";
import { EmailConfigError } from "@/features/email/types";

describe("getEmailConfig", () => {
  it("lê remetente, reply-to e destinatário de teste do ambiente", () => {
    expect(
      getEmailConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "LigueSemParar <contas@liguesemparar.com.br>", EMAIL_REPLY_TO: "suporte@liguesemparar.com.br", EMAIL_REDIRECT_TO: " teste@meu.com " }),
    ).toEqual({ from: "LigueSemParar <contas@liguesemparar.com.br>", replyTo: "suporte@liguesemparar.com.br", redirectTo: "teste@meu.com" });
  });

  it("com Resend, sem EMAIL_FROM → erro claro (precisa ser de um domínio verificado)", () => {
    expect(() => getEmailConfig({ RESEND_API_KEY: "k" })).toThrow(EmailConfigError);
    expect(() => getEmailConfig({ RESEND_API_KEY: "k" })).toThrow(/EMAIL_FROM/);
  });

  it("transporte 'log' (desenvolvimento) dispensa remetente real", () => {
    expect(getEmailConfig({ EMAIL_TRANSPORT: "log" }).from).toMatch(/@/);
  });

  it("remetente inválido é recusado", () => {
    expect(() => getEmailConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "isso não é um e-mail" })).toThrow(EmailConfigError);
  });

  it("EMAIL_REDIRECT_TO inválido é recusado (não deixa vazar para um endereço quebrado)", () => {
    expect(() => getEmailConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "a@b.com", EMAIL_REDIRECT_TO: "lixo" })).toThrow(/EMAIL_REDIRECT_TO/);
  });
});

describe("getEmailSender", () => {
  it("EMAIL_TRANSPORT=log usa o envio simulado, mesmo havendo chave", () => {
    expect(getEmailSender({ EMAIL_TRANSPORT: "log", RESEND_API_KEY: "k" })).toBeInstanceOf(LogSender);
  });

  it("com chave do Resend usa o Resend", () => {
    expect(getEmailSender({ RESEND_API_KEY: "k", EMAIL_FROM: "a@b.com" })).toBeInstanceOf(ResendSender);
  });

  it("sem chave e sem transporte 'log' → erro claro", () => {
    expect(() => getEmailSender({})).toThrow(EmailConfigError);
    expect(() => getEmailSender({})).toThrow(/RESEND_API_KEY/);
  });
});
