import { describe, expect, it } from "vitest";
import { createAuth, type Auth } from "@/lib/auth";
import { createUser } from "@/features/auth/users";
import { ForbiddenError, requireAdminSession, requireSession } from "@/features/auth/session";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const SECRET = "segredo-de-teste-com-mais-de-32-caracteres";

async function cookieFor(auth: Auth, email: string, role?: "admin" | "common") {
  await createUser(auth, { email, password: "senha-forte-123", name: email, role });
  const res = await auth.api.signInEmail({ body: { email, password: "senha-forte-123" }, asResponse: true });
  return new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
}

describe("papéis", () => {
  it("requireSession devolve o papel do usuário; sem papel explícito o padrão é comum", async () => {
    const auth = createAuth(t.db, SECRET);
    const admin = await requireSession(auth, await cookieFor(auth, "a@x.com", "admin"));
    const common = await requireSession(auth, await cookieFor(auth, "c@x.com"));
    expect(admin.role).toBe("admin");
    expect(common.role).toBe("common");
  });

  it("requireAdminSession deixa o admin passar e barra o comum com ForbiddenError", async () => {
    const auth = createAuth(t.db, SECRET);
    const adminHeaders = await cookieFor(auth, "a@x.com", "admin");
    const commonHeaders = await cookieFor(auth, "c@x.com", "common");
    await expect(requireAdminSession(auth, adminHeaders)).resolves.toMatchObject({ email: "a@x.com", role: "admin" });
    await expect(requireAdminSession(auth, commonHeaders)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
