import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { apiTokens } from "@/db/schema";
import {
  createApiToken,
  createTokenInput,
  hashToken,
  listApiTokens,
  parseBearer,
  revokeApiToken,
  verifyApiToken,
} from "@/features/api-tokens/service";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();

describe("createApiToken", () => {
  it("o token tem o formato vp_ + 43 caracteres base64url", async () => {
    const { token } = await createApiToken(t.db, { name: "PBX" }, "u1");
    expect(token).toMatch(/^vp_[A-Za-z0-9_-]{43}$/);
  });

  it("o banco guarda só o hash (a linha não contém o token) e o prefixo", async () => {
    const { token, row } = await createApiToken(t.db, { name: "PBX principal" }, "u1");
    const [stored] = await t.db.select().from(apiTokens).where(eq(apiTokens.id, row.id));
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(stored.prefix).toBe(token.slice(0, 8));
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored.name).toBe("PBX principal");
    expect(stored.createdBy).toBe("u1");
    expect(stored.revokedAt).toBeNull();
  });

  it("dois tokens criados são diferentes", async () => {
    const a = await createApiToken(t.db, { name: "A" }, "u1");
    const b = await createApiToken(t.db, { name: "B" }, "u1");
    expect(a.token).not.toBe(b.token);
  });
});

describe("listApiTokens", () => {
  it("não expõe hash nem token e lista os mais novos primeiro", async () => {
    const a = await createApiToken(t.db, { name: "Antigo" }, "u1");
    await t.db.update(apiTokens).set({ createdAt: new Date("2026-01-01T00:00:00Z") }).where(eq(apiTokens.id, a.row.id));
    const b = await createApiToken(t.db, { name: "Novo" }, "u1");
    const rows = await listApiTokens(t.db);
    expect(rows.map((r) => r.name)).toEqual(["Novo", "Antigo"]);
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(a.token);
    expect(dump).not.toContain(b.token);
    expect(dump).not.toContain("tokenHash");
    expect(dump).not.toContain(hashToken(a.token));
  });
});

describe("verifyApiToken", () => {
  it("aceita o token e devolve id e nome", async () => {
    const { token, row } = await createApiToken(t.db, { name: "PBX" }, "u1");
    expect(await verifyApiToken(t.db, token)).toEqual({ id: row.id, name: "PBX" });
  });

  it("token desconhecido → null", async () => {
    expect(await verifyApiToken(t.db, "vp_" + "x".repeat(43))).toBeNull();
    expect(await verifyApiToken(t.db, "")).toBeNull();
  });

  it("token revogado → null", async () => {
    const { token, row } = await createApiToken(t.db, { name: "PBX" }, "u1");
    expect(await revokeApiToken(t.db, row.id)).toBe(true);
    expect(await verifyApiToken(t.db, token)).toBeNull();
  });

  it("atualiza lastUsedAt e não regrava dentro de 1 minuto", async () => {
    const { token, row } = await createApiToken(t.db, { name: "PBX" }, "u1");
    const t0 = new Date("2026-12-01T12:00:00Z");
    await verifyApiToken(t.db, token, t0);
    const lastUsed = async () => (await t.db.select().from(apiTokens).where(eq(apiTokens.id, row.id)))[0].lastUsedAt;
    expect(await lastUsed()).toEqual(t0);

    await verifyApiToken(t.db, token, new Date(t0.getTime() + 30_000));
    expect(await lastUsed()).toEqual(t0); // dentro de 1 minuto: não regrava

    const t2 = new Date(t0.getTime() + 61_000);
    await verifyApiToken(t.db, token, t2);
    expect(await lastUsed()).toEqual(t2);
  });
});

describe("revokeApiToken", () => {
  it("revoga uma vez (segunda chamada → false) e mantém a linha", async () => {
    const { row } = await createApiToken(t.db, { name: "PBX" }, "u1");
    expect(await revokeApiToken(t.db, row.id)).toBe(true);
    expect(await revokeApiToken(t.db, row.id)).toBe(false);
    const [stored] = await t.db.select().from(apiTokens).where(eq(apiTokens.id, row.id));
    expect(stored.revokedAt).toBeInstanceOf(Date);
  });

  it("id inexistente → false", async () => {
    expect(await revokeApiToken(t.db, "00000000-0000-0000-0000-000000000000")).toBe(false);
  });
});

describe("createTokenInput", () => {
  it("nome vazio ou só espaços é rejeitado", () => {
    expect(createTokenInput.safeParse({ name: "" }).success).toBe(false);
    expect(createTokenInput.safeParse({ name: "   " }).success).toBe(false);
  });
  it("nome é aparado e limitado a 60 caracteres", () => {
    expect(createTokenInput.parse({ name: "  PBX  " }).name).toBe("PBX");
    expect(createTokenInput.safeParse({ name: "x".repeat(61) }).success).toBe(false);
  });
});

describe("parseBearer", () => {
  it("extrai o token do esquema Bearer (sem diferenciar maiúsculas)", () => {
    expect(parseBearer("Bearer abc")).toBe("abc");
    expect(parseBearer("bearer abc")).toBe("abc");
  });
  it.each([null, "", "Bearer", "Bearer ", "Basic abc", "Bearer a b", "abc"])("%j → null", (h) => {
    expect(parseBearer(h)).toBeNull();
  });
});
