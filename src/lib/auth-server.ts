import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getEnv } from "@/env";
import { requireSession, UnauthorizedError } from "@/features/auth/session";
import { createAuth, type Auth } from "./auth";

let auth: Auth | undefined;

export function getAuth(): Auth {
  auth ??= createAuth(getDb(), getEnv().BETTER_AUTH_SECRET, process.env.BETTER_AUTH_URL);
  return auth;
}

/** Para Server Components/Actions: devolve o usuário ou redireciona para /login. */
export async function requireUser(): Promise<{ userId: string; email: string }> {
  try {
    return await requireSession(getAuth(), await headers());
  } catch (e) {
    if (e instanceof UnauthorizedError) redirect("/login");
    throw e;
  }
}
