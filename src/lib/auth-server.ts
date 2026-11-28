import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getEnv } from "@/env";
import { ForbiddenError, requireAdminSession, requireSession, UnauthorizedError, type SessionUser } from "@/features/auth/session";
import { createAuth, type Auth } from "./auth";

let auth: Auth | undefined;

export function getAuth(): Auth {
  auth ??= createAuth(getDb(), getEnv().BETTER_AUTH_SECRET, process.env.BETTER_AUTH_URL);
  return auth;
}

/** Para Server Components/Actions: devolve o usuário ou redireciona para /login. */
export async function requireUser(): Promise<SessionUser> {
  try {
    return await requireSession(getAuth(), await headers());
  } catch (e) {
    if (e instanceof UnauthorizedError) redirect("/login");
    throw e;
  }
}

/** Para a gestão de usuários: não-admin volta para /clients; sem sessão vai para /login. */
export async function requireAdmin(): Promise<SessionUser> {
  try {
    return await requireAdminSession(getAuth(), await headers());
  } catch (e) {
    if (e instanceof UnauthorizedError) redirect("/login");
    if (e instanceof ForbiddenError) redirect("/clients");
    throw e;
  }
}

/** Para rotas de API: sem sessão lança UnauthorizedError (a rota responde 401), nunca redireciona. */
export async function requireApiUser(headers: Headers): Promise<SessionUser> {
  return requireSession(getAuth(), headers);
}
