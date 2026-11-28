import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { account, session, user } from "@/db/schema";
import { createUser, ROLES, type Role } from "@/features/auth/users";
import type { Auth } from "@/lib/auth";

export type UserDeps = { db: Db; auth: Auth };

export type UserErrorCode = "EMAIL_IN_USE" | "LAST_ADMIN" | "SELF_DELETE" | "NOT_FOUND";

export class UserError extends Error {
  constructor(readonly code: UserErrorCode) {
    super(code);
    this.name = "UserError";
  }
}

export type UserRow = { id: string; name: string; email: string; role: Role; createdAt: Date };

const password = z.string().min(8, "A senha precisa ter ao menos 8 caracteres");
const profile = z.object({
  name: z.string().trim().min(1, "Informe o nome"),
  email: z.string().trim().toLowerCase().email("E-mail inválido"),
  role: z.enum(ROLES),
});
const createInput = profile.extend({ password });

const toRow = (r: typeof user.$inferSelect): UserRow => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: r.role === "admin" ? "admin" : "common",
  createdAt: r.createdAt,
});

export async function listUsers(db: Db): Promise<UserRow[]> {
  const rows = await db.select().from(user).orderBy(asc(user.name));
  return rows.map(toRow);
}

export async function getUser(db: Db, id: string): Promise<UserRow | null> {
  const [row] = await db.select().from(user).where(eq(user.id, id));
  return row ? toRow(row) : null;
}

async function emailTaken(db: Db, email: string, exceptId?: string): Promise<boolean> {
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(exceptId ? and(eq(user.email, email), ne(user.id, exceptId)) : eq(user.email, email));
  return rows.length > 0;
}

async function otherAdmins(db: Db, exceptId: string): Promise<number> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(user)
    .where(and(eq(user.role, "admin"), ne(user.id, exceptId)));
  return Number(n);
}

export async function createUserAccount(deps: UserDeps, raw: z.input<typeof createInput>): Promise<UserRow> {
  const data = createInput.parse(raw);
  if (await emailTaken(deps.db, data.email)) throw new UserError("EMAIL_IN_USE");
  const created = await createUser(deps.auth, data);
  return (await getUser(deps.db, created.id))!;
}

export async function updateUser(deps: UserDeps, id: string, raw: z.input<typeof profile>): Promise<UserRow> {
  const data = profile.parse(raw);
  const current = await getUser(deps.db, id);
  if (!current) throw new UserError("NOT_FOUND");
  if (await emailTaken(deps.db, data.email, id)) throw new UserError("EMAIL_IN_USE");
  if (current.role === "admin" && data.role !== "admin" && (await otherAdmins(deps.db, id)) === 0) {
    throw new UserError("LAST_ADMIN");
  }
  await deps.db.update(user).set({ ...data, updatedAt: sql`now()` }).where(eq(user.id, id));
  return (await getUser(deps.db, id))!;
}

/** Define uma nova senha e encerra todas as sessões do usuário. */
export async function resetPassword(deps: UserDeps, id: string, rawPassword: string): Promise<void> {
  const { password: pwd } = z.object({ password }).parse({ password: rawPassword });
  if (!(await getUser(deps.db, id))) throw new UserError("NOT_FOUND");
  const ctx = await deps.auth.$context;
  const hash = await ctx.password.hash(pwd);
  await deps.db
    .update(account)
    .set({ password: hash, updatedAt: sql`now()` })
    .where(and(eq(account.userId, id), eq(account.providerId, "credential")));
  await deps.db.delete(session).where(eq(session.userId, id));
}

export async function deleteUser(deps: UserDeps, id: string, actingUserId: string): Promise<void> {
  if (id === actingUserId) throw new UserError("SELF_DELETE");
  const current = await getUser(deps.db, id);
  if (!current) throw new UserError("NOT_FOUND");
  if (current.role === "admin" && (await otherAdmins(deps.db, id)) === 0) throw new UserError("LAST_ADMIN");
  await deps.db.delete(user).where(eq(user.id, id)); // account e session saem em cascata
}
