import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { apiTokens } from "@/db/schema";
import { createApiToken, hashToken } from "@/features/api-tokens/service";
import { setupTestDb } from "../db/helpers";

const h = vi.hoisted(() => ({ requireAdmin: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/auth-server", () => ({ requireAdmin: h.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidate }));

import { createApiTokenAction, revokeApiTokenAction } from "@/app/(app)/settings/api-token-actions";

const t = setupTestDb();
const ADMIN = { userId: "admin-1", email: "a@exemplo.com", name: "Admin", role: "admin" as const };
const form = (name: string) => {
  const f = new FormData();
  f.set("name", name);
  return f;
};

// As ações usam `getDb()` (DATABASE_URL); aponta para o mesmo banco de teste (mesma conexão do `setupTestDb`).
const savedUrl = process.env.DATABASE_URL;
beforeAll(() => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
});
afterAll(() => {
  if (savedUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = savedUrl;
});
beforeEach(() => {
  h.requireAdmin.mockReset().mockResolvedValue(ADMIN);
  h.revalidate.mockReset();
});

describe("createApiTokenAction", () => {
  it("não-administrador: requireAdmin barra e nada é criado", async () => {
    h.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(createApiTokenAction({}, form("PBX"))).rejects.toThrow("NEXT_REDIRECT");
    expect(await t.db.select().from(apiTokens)).toHaveLength(0);
  });

  it("cria: devolve o token uma única vez, grava só o hash e revalida /settings", async () => {
    const res = await createApiTokenAction({}, form("  PBX principal  "));
    expect(res.error).toBeUndefined();
    expect(res.token).toMatch(/^vp_[A-Za-z0-9_-]{43}$/);
    const [row] = await t.db.select().from(apiTokens);
    expect(row).toMatchObject({ name: "PBX principal", createdBy: "admin-1", tokenHash: hashToken(res.token!) });
    expect(JSON.stringify(row)).not.toContain(res.token!);
    expect(h.revalidate).toHaveBeenCalledWith("/settings");
  });

  it("nome vazio → mensagem de erro, sem criar nada", async () => {
    const res = await createApiTokenAction({}, form("   "));
    expect(res).toEqual({ error: "Informe um nome para o token." });
    expect(await t.db.select().from(apiTokens)).toHaveLength(0);
    expect(h.revalidate).not.toHaveBeenCalled();
  });
});

describe("revokeApiTokenAction", () => {
  it("não-administrador: nada é revogado", async () => {
    const { row } = await createApiToken(t.db, { name: "PBX" }, "u1");
    h.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(revokeApiTokenAction(row.id)).rejects.toThrow("NEXT_REDIRECT");
    const [stored] = await t.db.select().from(apiTokens).where(eq(apiTokens.id, row.id));
    expect(stored.revokedAt).toBeNull();
  });

  it("revoga e revalida /settings", async () => {
    const { row } = await createApiToken(t.db, { name: "PBX" }, "u1");
    expect(await revokeApiTokenAction(row.id)).toEqual({ ok: true });
    const [stored] = await t.db.select().from(apiTokens).where(eq(apiTokens.id, row.id));
    expect(stored.revokedAt).toBeInstanceOf(Date);
    expect(h.revalidate).toHaveBeenCalledWith("/settings");
  });

  it("id inexistente ou já revogado → erro", async () => {
    const { row } = await createApiToken(t.db, { name: "PBX" }, "u1");
    await revokeApiTokenAction(row.id);
    expect(await revokeApiTokenAction(row.id)).toEqual({ error: "Token não encontrado ou já revogado." });
    expect(await revokeApiTokenAction("00000000-0000-0000-0000-000000000000")).toEqual({ error: "Token não encontrado ou já revogado." });
  });
});
