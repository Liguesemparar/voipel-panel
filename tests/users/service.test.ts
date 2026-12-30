import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { account, session, user } from "@/db/schema";
import { createAuth } from "@/lib/auth";
import {
  createUserAccount,
  deleteUser,
  listUsers,
  resetPassword,
  updateUser,
  UserError,
} from "@/features/users/service";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
const deps = () => ({ db: t.db, auth: createAuth(t.db, SECRET) });
const input = (over: Partial<{ name: string; email: string; password: string; role: "admin" | "common" }> = {}) => ({
  name: "Maria",
  email: "maria@exemplo.com",
  password: "senha-forte-123",
  role: "common" as const,
  ...over,
});

describe("createUserAccount", () => {
  it("cria o usuário com papel e senha que permitem login", async () => {
    const d = deps();
    const u = await createUserAccount(d, input({ role: "admin" }));
    expect(u).toMatchObject({ email: "maria@exemplo.com", name: "Maria", role: "admin" });
    const res = await d.auth.api.signInEmail({ body: { email: "maria@exemplo.com", password: "senha-forte-123" } });
    expect(res.user.email).toBe("maria@exemplo.com");
  });

  it("e-mail repetido (sem diferenciar maiúsculas) → UserError EMAIL_IN_USE", async () => {
    const d = deps();
    await createUserAccount(d, input());
    const err = await createUserAccount(d, input({ email: "MARIA@exemplo.com" })).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.code).toBe("EMAIL_IN_USE");
  });

  it.each([
    [{ password: "curta" }, /password/],
    [{ email: "nao-e-email" }, /email/],
    [{ name: "  " }, /name/],
    [{ role: "root" as never }, /role/],
  ])("entrada inválida %j é rejeitada", async (over, msg) => {
    await expect(createUserAccount(deps(), input(over))).rejects.toThrow(msg);
  });
});

describe("listUsers", () => {
  it("ordena por nome e traz papel e data de criação", async () => {
    const d = deps();
    await createUserAccount(d, input({ name: "Zé", email: "ze@x.com" }));
    await createUserAccount(d, input({ name: "Ana", email: "ana@x.com", role: "admin" }));
    const rows = await listUsers(t.db);
    expect(rows.map((r) => [r.name, r.role])).toEqual([["Ana", "admin"], ["Zé", "common"]]);
    expect(rows[0].createdAt).toBeInstanceOf(Date);
  });
});

describe("updateUser", () => {
  it("altera nome, e-mail e papel", async () => {
    const d = deps();
    await createUserAccount(d, input({ role: "admin", email: "a1@x.com" }));
    const u = await createUserAccount(d, input({ email: "b@x.com" }));
    const up = await updateUser(d, u.id, { name: "Maria Silva", email: "maria.silva@x.com", role: "admin" });
    expect(up).toMatchObject({ name: "Maria Silva", email: "maria.silva@x.com", role: "admin" });
  });

  it("e-mail de outro usuário → EMAIL_IN_USE", async () => {
    const d = deps();
    await createUserAccount(d, input({ email: "a@x.com" }));
    const b = await createUserAccount(d, input({ email: "b@x.com" }));
    await expect(updateUser(d, b.id, { name: "B", email: "a@x.com", role: "common" })).rejects.toMatchObject({ code: "EMAIL_IN_USE" });
  });

  it("não deixa rebaixar o último admin; com outro admin presente, deixa", async () => {
    const d = deps();
    const a = await createUserAccount(d, input({ email: "a@x.com", role: "admin" }));
    await expect(updateUser(d, a.id, { name: "A", email: "a@x.com", role: "common" })).rejects.toMatchObject({ code: "LAST_ADMIN" });
    await createUserAccount(d, input({ email: "b@x.com", role: "admin" }));
    const up = await updateUser(d, a.id, { name: "A", email: "a@x.com", role: "common" });
    expect(up.role).toBe("common");
  });

  it("usuário inexistente → NOT_FOUND", async () => {
    await expect(updateUser(deps(), "nao-existe", { name: "X", email: "x@x.com", role: "common" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("resetPassword", () => {
  it("troca a senha e encerra as sessões do usuário", async () => {
    const d = deps();
    const u = await createUserAccount(d, input());
    await d.auth.api.signInEmail({ body: { email: u.email, password: "senha-forte-123" } });
    expect(await t.db.select().from(session).where(eq(session.userId, u.id))).toHaveLength(1);

    await resetPassword(d, u.id, "outra-senha-456");

    expect(await t.db.select().from(session).where(eq(session.userId, u.id))).toHaveLength(0);
    await expect(d.auth.api.signInEmail({ body: { email: u.email, password: "senha-forte-123" } })).rejects.toThrow();
    await expect(d.auth.api.signInEmail({ body: { email: u.email, password: "outra-senha-456" } })).resolves.toBeTruthy();
  });

  it("senha curta é rejeitada", async () => {
    const d = deps();
    const u = await createUserAccount(d, input());
    await expect(resetPassword(d, u.id, "curta")).rejects.toThrow(/password/);
  });
});

describe("deleteUser", () => {
  it("remove o usuário, a conta e as sessões", async () => {
    const d = deps();
    const admin = await createUserAccount(d, input({ email: "a@x.com", role: "admin" }));
    const u = await createUserAccount(d, input({ email: "b@x.com" }));
    await d.auth.api.signInEmail({ body: { email: "b@x.com", password: "senha-forte-123" } });
    await deleteUser(d, u.id, admin.id);
    expect(await t.db.select().from(user).where(eq(user.id, u.id))).toHaveLength(0);
    expect(await t.db.select().from(account).where(eq(account.userId, u.id))).toHaveLength(0);
    expect(await t.db.select().from(session).where(eq(session.userId, u.id))).toHaveLength(0);
  });

  it("ninguém exclui a si mesmo", async () => {
    const d = deps();
    const a = await createUserAccount(d, input({ email: "a@x.com", role: "admin" }));
    await createUserAccount(d, input({ email: "b@x.com", role: "admin" }));
    await expect(deleteUser(d, a.id, a.id)).rejects.toMatchObject({ code: "SELF_DELETE" });
  });

  it("o último admin não pode ser excluído", async () => {
    const d = deps();
    const a = await createUserAccount(d, input({ email: "a@x.com", role: "admin" }));
    const c = await createUserAccount(d, input({ email: "c@x.com", role: "common" }));
    // quem age é um usuário comum "fantasma" apenas para este teste de regra
    await expect(deleteUser(d, a.id, c.id)).rejects.toMatchObject({ code: "LAST_ADMIN" });
  });
});
