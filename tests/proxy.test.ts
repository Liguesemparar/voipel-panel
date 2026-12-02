import { describe, expect, it } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "@/proxy";

const runs = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe("matcher do proxy", () => {
  it.each(["/api/v1/franchise", "/api/cron/sync", "/api/auth/sign-in/email", "/login"])("%s não passa pelo proxy (tem autenticação própria)", (url) => {
    expect(runs(url)).toBe(false);
  });

  it.each(["/docs", "/docs/", "/docs/autenticacao"])("%s é pública (a documentação da API não exige login)", (url) => {
    expect(runs(url)).toBe(false);
  });

  it.each(["/documents", "/docsx", "/docs-admin", "/api/v1", "/api/v10/x", "/api/v1x"])("%s NÃO é liberada por engano (só /docs e /api/v1/ são)", (url) => {
    expect(runs(url)).toBe(true);
  });

  it.each(["/", "/settings", "/clients", "/api/settings/report-preview", "/api/invoices/abc/pdf"])("%s passa pelo proxy (exige sessão)", (url) => {
    expect(runs(url)).toBe(true);
  });
});
