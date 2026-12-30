import { describe, expect, it } from "vitest";
import { createAuth } from "@/lib/auth";
import { createUser } from "@/features/auth/users";
import { requireSession, UnauthorizedError } from "@/features/auth/session";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const SECRET = "segredo-de-teste-com-mais-de-32-caracteres";

describe("requireSession", () => {
  it("sem cookie lança UnauthorizedError", async () => {
    const auth = createAuth(t.db, SECRET);
    await expect(requireSession(auth, new Headers())).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("com sessão válida devolve o e-mail do usuário", async () => {
    const auth = createAuth(t.db, SECRET);
    await createUser(auth, { email: "equipe@exemplo.com", password: "senha-forte-123", name: "Equipe" });
    const res = await auth.api.signInEmail({
      body: { email: "equipe@exemplo.com", password: "senha-forte-123" },
      asResponse: true,
    });
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const session = await requireSession(auth, new Headers({ cookie }));
    expect(session.email).toBe("equipe@exemplo.com");
  });

  it("cadastro público está desabilitado", async () => {
    const auth = createAuth(t.db, SECRET);
    await expect(
      auth.api.signUpEmail({ body: { email: "x@y.com", password: "senha-forte-123", name: "X" } }),
    ).rejects.toThrow();
  });

  it("senha errada não cria sessão", async () => {
    const auth = createAuth(t.db, SECRET);
    await createUser(auth, { email: "equipe@exemplo.com", password: "senha-forte-123", name: "Equipe" });
    await expect(
      auth.api.signInEmail({ body: { email: "equipe@exemplo.com", password: "errada-errada" } }),
    ).rejects.toThrow();
  });
});
