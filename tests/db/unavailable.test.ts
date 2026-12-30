import { describe, expect, it } from "vitest";
import { isDbUnavailable } from "@/db/unavailable";

const pg = (code: string) => Object.assign(new Error("x"), { code });
const wrapped = (cause: unknown) => Object.assign(new Error("Failed query"), { cause }); // como o DrizzleQueryError

describe("isDbUnavailable", () => {
  it.each([
    ["quota estourada (53000)", pg("53000")],
    ["sem conexões (53300)", pg("53300")],
    ["banco indisponível agora (57P03)", pg("57P03")],
    ["falha de conexão (08006)", pg("08006")],
    ["conexão recusada", pg("ECONNREFUSED")],
    ["host não resolve", pg("ENOTFOUND")],
    ["tempo esgotado", pg("ETIMEDOUT")],
    ["conexão derrubada", pg("ECONNRESET")],
  ])("%s → indisponível", (_n, err) => {
    expect(isDbUnavailable(err)).toBe(true);
    expect(isDbUnavailable(wrapped(err))).toBe(true);
  });

  it("erro de timeout do pool (sem código) → indisponível", () => {
    expect(isDbUnavailable(new Error("timeout exceeded when trying to connect"))).toBe(true);
    expect(isDbUnavailable(new Error("Connection terminated unexpectedly"))).toBe(true);
  });

  it.each([
    ["SQL inválido (42601)", pg("42601")],
    ["tabela inexistente (42P01)", pg("42P01")],
    ["violação de unicidade (23505)", pg("23505")],
    ["senha recusada (28P01)", pg("28P01")],
    ["erro qualquer", new Error("boom")],
  ])("%s → NÃO é indisponibilidade", (_n, err) => {
    expect(isDbUnavailable(err)).toBe(false);
    expect(isDbUnavailable(wrapped(err))).toBe(false);
  });

  it("valores estranhos não lançam", () => {
    expect(isDbUnavailable(undefined)).toBe(false);
    expect(isDbUnavailable("texto")).toBe(false);
  });
});
