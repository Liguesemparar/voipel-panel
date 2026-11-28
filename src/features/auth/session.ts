import type { Auth } from "@/lib/auth";

export class UnauthorizedError extends Error {
  constructor() {
    super("Não autenticado");
    this.name = "UnauthorizedError";
  }
}

export async function requireSession(
  auth: Auth,
  headers: Headers,
): Promise<{ userId: string; email: string }> {
  const session = await auth.api.getSession({ headers });
  if (!session) throw new UnauthorizedError();
  return { userId: session.user.id, email: session.user.email };
}
