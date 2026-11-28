import { describe, expect, it } from "vitest";
import { parseEnv } from "@/env";

const valid = {
  DATABASE_URL: "postgres://u:p@localhost:5432/voipel",
  PORTAONE_BASE_URL: "https://example.com:8442/",
  PORTAONE_LOGIN: "LOGIN",
  PORTAONE_API_TOKEN: "token",
  CRON_SECRET: "cron-secret",
  BETTER_AUTH_SECRET: "auth-secret-with-enough-length-1234567890",
};

describe("parseEnv", () => {
  it("lança erro listando DATABASE_URL quando vazio", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it("remove a barra final de PORTAONE_BASE_URL", () => {
    expect(parseEnv(valid).PORTAONE_BASE_URL).toBe("https://example.com:8442");
  });
});
