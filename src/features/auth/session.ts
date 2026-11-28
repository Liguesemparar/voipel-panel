import type { Auth } from "@/lib/auth";
import type { Role } from "./users";

export class UnauthorizedError extends Error {
  constructor() {
    super("Não autenticado");
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Sem permissão");
    this.name = "ForbiddenError";
  }
}

export type SessionUser = { userId: string; email: string; name: string; role: Role };

export async function requireSession(auth: Auth, headers: Headers): Promise<SessionUser> {
  const session = await auth.api.getSession({ headers });
  if (!session) throw new UnauthorizedError();
  const role = (session.user as { role?: string }).role === "admin" ? "admin" : "common";
  return { userId: session.user.id, email: session.user.email, name: session.user.name, role };
}

/** Só administradores passam (gestão de usuários). */
export async function requireAdminSession(auth: Auth, headers: Headers): Promise<SessionUser> {
  const user = await requireSession(auth, headers);
  if (user.role !== "admin") throw new ForbiddenError();
  return user;
}
