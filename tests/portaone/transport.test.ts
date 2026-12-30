import { describe, expect, it } from "vitest";
import { createPortaOneTransport, PortaOneError } from "@/lib/portaone/transport";
import { fakePortaOne } from "./fake";

const base = "https://po.example:8444";

describe("createPortaOneTransport", () => {
  it("autentica com login + senha quando a credencial é uma senha", async () => {
    const { fetchFn, calls, logins } = fakePortaOne(() => ({ ok: 1 }));
    const t = createPortaOneTransport({ baseUrl: `${base}/`, credentials: { login: "LOGIN", password: "S3NH4" }, fetch: fetchFn });
    await t.call("Account/get_account_list", { limit: 5 });
    await t.call("Account/get_account_list", { limit: 5 });
    expect(logins()).toBe(1);
    expect(calls[0].url).toBe(`${base}/rest/Session/login`);
    expect(calls[0].body).toEqual({ params: { login: "LOGIN", password: "S3NH4" } });
    expect(calls[1].headers.Authorization).toBe("Bearer jwt-1");
    expect(calls[1].url).toBe(`${base}/rest/Account/get_account_list`);
  });

  it("autentica com login + token quando a credencial é um token", async () => {
    const { fetchFn, calls } = fakePortaOne(() => ({ ok: 1 }));
    const t = createPortaOneTransport({ baseUrl: base, credentials: { login: "LOGIN", token: "TOK" }, fetch: fetchFn });
    await t.call("X/y", {});
    expect(calls[0].body).toEqual({ params: { login: "LOGIN", token: "TOK" } });
  });

  it("nunca coloca a senha na mensagem de erro", async () => {
    const { fetchFn } = fakePortaOne(() => ({ faultstring: "falhou com S3NH4", faultcode: "Server.X" }));
    const t = createPortaOneTransport({ baseUrl: base, credentials: { login: "LOGIN", password: "S3NH4" }, fetch: fetchFn });
    const err = await t.call("X/y", {}).catch((e) => e);
    expect(err).toBeInstanceOf(PortaOneError);
    expect(err.message).not.toContain("S3NH4");
  });

  it("relogina uma vez quando o access token é recusado", async () => {
    let first = true;
    const { fetchFn, logins } = fakePortaOne(() => {
      if (first) {
        first = false;
        return { faultstring: "expired", faultcode: "Client.Session.check_auth.failed_to_process_access_token" };
      }
      return { ok: 1 };
    });
    const t = createPortaOneTransport({ baseUrl: base, credentials: { login: "LOGIN", password: "x" }, fetch: fetchFn });
    await expect(t.call("X/y", {})).resolves.toEqual({ ok: 1 });
    expect(logins()).toBe(2);
  });

  it("chamadas simultâneas compartilham um único login", async () => {
    const { fetchFn, logins } = fakePortaOne(() => ({ ok: 1 }));
    const t = createPortaOneTransport({ baseUrl: base, credentials: { login: "LOGIN", password: "x" }, fetch: fetchFn });
    await Promise.all([t.call("A/a", {}), t.call("B/b", {}), t.call("C/c", {})]);
    expect(logins()).toBe(1);
  });

  it("login recusado em chamadas simultâneas gera UMA tentativa só (evita bloquear a conta)", async () => {
    const { fetchFn, logins } = fakePortaOne(
      () => ({ ok: 1 }),
      () => ({ faultcode: "Server.Session.auth_failed", faultstring: "The login or password is incorrect." }),
    );
    const t = createPortaOneTransport({ baseUrl: base, credentials: { login: "LOGIN", password: "ruim" }, fetch: fetchFn });
    const results = await Promise.allSettled([t.call("A/a", {}), t.call("B/b", {}), t.call("C/c", {})]);
    expect(results.every((r) => r.status === "rejected")).toBe(true);
    expect((results[0] as PromiseRejectedResult).reason).toMatchObject({ faultcode: "Server.Session.auth_failed" });
    expect(logins()).toBe(1);
  });

  it("sessão recusada em chamadas simultâneas faz um único relogin", async () => {
    const { fetchFn, logins } = fakePortaOne((_m, _p, call) =>
      call.headers.Authorization === "Bearer jwt-1"
        ? { faultstring: "expired", faultcode: "Client.Session.check_auth.failed_to_process_access_token" }
        : { ok: 1 },
    );
    const t = createPortaOneTransport({ baseUrl: base, credentials: { login: "LOGIN", password: "x" }, fetch: fetchFn });
    const out = await Promise.all([t.call("A/a", {}), t.call("B/b", {}), t.call("C/c", {})]);
    expect(out).toEqual([{ ok: 1 }, { ok: 1 }, { ok: 1 }]);
    expect(logins()).toBe(2); // jwt-1 (recusado) + um único jwt-2 compartilhado
  });

  describe("senhas alternadas (credencial principal + alternativa)", () => {
    const AUTH_FAIL = { faultcode: "Server.Session.auth_failed", faultstring: "The login or password is incorrect." };
    const creds = [
      { login: "LOGIN", password: "SENHA-A" },
      { login: "LOGIN", password: "SENHA-B" },
    ];
    /** Portal falso que só aceita as senhas de `valid`; guarda a ordem das tentativas. */
    function portal(valid: string[]) {
      const tried: string[] = [];
      const f = fakePortaOne(
        () => ({ ok: 1 }),
        (n) => {
          const last = f.calls.at(-1)!.body.params.password as string;
          tried.push(last);
          return valid.includes(last) ? { access_token: `jwt-${n}`, refresh_token: "r", expires_in: 1 } : AUTH_FAIL;
        },
      );
      return { ...f, tried };
    }

    it("com a principal válida, não toca na alternativa", async () => {
      const p = portal(["SENHA-A"]);
      const t = createPortaOneTransport({ baseUrl: base, credentials: creds, fetch: p.fetchFn });
      await t.call("X/y", {});
      expect(p.tried).toEqual(["SENHA-A"]);
    });

    it("principal recusada: cai na alternativa e fica com ela (não bate de novo na recusada)", async () => {
      const p = portal(["SENHA-B"]);
      const reported: number[] = [];
      const t = createPortaOneTransport({ baseUrl: base, credentials: creds, fetch: p.fetchFn, onActive: (i) => void reported.push(i) });
      await expect(t.call("X/y", {})).resolves.toEqual({ ok: 1 });
      expect(p.tried).toEqual(["SENHA-A", "SENHA-B"]);
      expect(reported).toEqual([1]);
    });

    it("sessão expirada depois da troca: o relogin começa pela senha que funcionou", async () => {
      const tried: string[] = [];
      const f = fakePortaOne(
        (_m, _p, call) => (call.headers.Authorization === "Bearer jwt-2" ? { faultstring: "x", faultcode: "Client.Session.check_auth.failed" } : { ok: 1 }),
        (n) => {
          const pw = f.calls.at(-1)!.body.params.password as string;
          tried.push(pw);
          return pw === "SENHA-B" ? { access_token: `jwt-${n}` } : AUTH_FAIL;
        },
      );
      const t = createPortaOneTransport({ baseUrl: base, credentials: creds, fetch: f.fetchFn });
      await expect(t.call("X/y", {})).resolves.toEqual({ ok: 1 });
      expect(tried).toEqual(["SENHA-A", "SENHA-B", "SENHA-B"]); // 1º login: A recusada + B; relogin: direto na B
    });

    it("a dica (preferred) faz começar pela alternativa, sem tentativa na recusada", async () => {
      const p = portal(["SENHA-B"]);
      const reported: number[] = [];
      const t = createPortaOneTransport({
        baseUrl: base,
        credentials: creds,
        fetch: p.fetchFn,
        preferred: async () => 1,
        onActive: (i) => void reported.push(i),
      });
      await t.call("X/y", {});
      expect(p.tried).toEqual(["SENHA-B"]);
      expect(reported).toEqual([]); // nada mudou em relação à dica
    });

    it("dica desatualizada (a preferida foi trocada de novo): tenta a outra e avisa a mudança", async () => {
      const p = portal(["SENHA-A"]);
      const reported: number[] = [];
      const t = createPortaOneTransport({ baseUrl: base, credentials: creds, fetch: p.fetchFn, preferred: () => 1, onActive: (i) => void reported.push(i) });
      await t.call("X/y", {});
      expect(p.tried).toEqual(["SENHA-B", "SENHA-A"]);
      expect(reported).toEqual([0]);
    });

    it("as duas recusadas: erro de autenticação, uma tentativa de cada, e a senha não vaza", async () => {
      const p = portal([]);
      const t = createPortaOneTransport({ baseUrl: base, credentials: creds, fetch: p.fetchFn });
      const results = await Promise.allSettled([t.call("A/a", {}), t.call("B/b", {})]);
      expect(results.every((r) => r.status === "rejected")).toBe(true);
      expect((results[0] as PromiseRejectedResult).reason).toMatchObject({ faultcode: "Server.Session.auth_failed" });
      expect(p.tried).toEqual(["SENHA-A", "SENHA-B"]);
    });

    it("falha que não é de autenticação (rede/portal) NÃO troca de senha", async () => {
      const p = fakePortaOne(() => ({ ok: 1 }), () => ({ faultcode: "Server.Internal", faultstring: "boom SENHA-B" }));
      const t = createPortaOneTransport({ baseUrl: base, credentials: creds, fetch: p.fetchFn });
      const err = await t.call("X/y", {}).catch((e) => e);
      expect(err).toMatchObject({ faultcode: "Server.Internal" });
      expect(err.message).not.toContain("SENHA-B");
      expect(p.logins()).toBe(1);
    });
  });
});
