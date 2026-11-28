"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { createUserAccount, deleteUser, resetPassword, updateUser, UserError, type UserErrorCode } from "@/features/users/service";
import { getAuth, requireAdmin } from "@/lib/auth-server";

export type UserActionState = { error?: string; ok?: boolean };

const MESSAGES: Record<UserErrorCode, string> = {
  EMAIL_IN_USE: "Já existe um usuário com esse e-mail.",
  LAST_ADMIN: "Precisa existir ao menos um administrador. Promova outro usuário antes.",
  SELF_DELETE: "Você não pode excluir o seu próprio usuário.",
  NOT_FOUND: "Usuário não encontrado.",
};

function message(e: unknown): string {
  if (e instanceof UserError) return MESSAGES[e.code];
  if (e instanceof ZodError) return e.issues.map((i) => i.message).join(" ");
  throw e;
}

const deps = () => ({ db: getDb(), auth: getAuth() });
const profile = (f: FormData) => ({
  name: String(f.get("name") ?? ""),
  email: String(f.get("email") ?? ""),
  role: String(f.get("role") ?? "common") as "admin" | "common",
});

export async function createUserAction(_prev: UserActionState, form: FormData): Promise<UserActionState> {
  await requireAdmin();
  try {
    await createUserAccount(deps(), { ...profile(form), password: String(form.get("password") ?? "") });
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/users");
  redirect("/users");
}

export async function updateUserAction(id: string, _prev: UserActionState, form: FormData): Promise<UserActionState> {
  await requireAdmin();
  try {
    await updateUser(deps(), id, profile(form));
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/users");
  return { ok: true };
}

export async function resetPasswordAction(id: string, _prev: UserActionState, form: FormData): Promise<UserActionState> {
  await requireAdmin();
  try {
    await resetPassword(deps(), id, String(form.get("password") ?? ""));
  } catch (e) {
    return { error: message(e) };
  }
  return { ok: true };
}

export async function deleteUserAction(id: string): Promise<UserActionState> {
  const admin = await requireAdmin();
  try {
    await deleteUser(deps(), id, admin.userId);
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/users");
  redirect("/users");
}
