export class PortaOneError extends Error {
  readonly faultcode: string;
  constructor(message: string, faultcode: string) {
    super(message);
    this.name = "PortaOneError";
    this.faultcode = faultcode;
  }
}

/** Login do PortaBilling: usuário + (API token OU senha da interface web). */
export type PortaOneCredentials = { login: string } & ({ token: string; password?: never } | { password: string; token?: never });

export type PortaOneTransportOptions = {
  baseUrl: string;
  credentials: PortaOneCredentials;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

/** Corpo JSON da resposta; quem chama faz o cast dos campos que lê. */
export type PortaOneResponse = Record<string, unknown>;

export type PortaOneTransport = {
  /** `POST {base}/rest/{method}` autenticado; relogina uma vez se o access token for recusado. */
  call(method: string, params: unknown): Promise<PortaOneResponse>;
};

const AUTH_FAULT = "Client.Session.check_auth";

/**
 * Camada HTTP comum a todos os clientes PortaOne: login (token ou senha), reaproveitamento do access token
 * (vale 48 h), relogin em caso de sessão recusada, timeout e erros tipados sem vazar o segredo.
 */
export function createPortaOneTransport(opts: PortaOneTransportOptions): PortaOneTransport {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/+$/, "");
  const { login: loginName, ...secret } = opts.credentials;
  const secretValue = "token" in secret && secret.token ? secret.token : (secret as { password: string }).password;
  let accessToken: string | undefined;

  const redact = (s: string) => (secretValue ? s.split(secretValue).join("***") : s);

  async function post(method: string, params: unknown, auth: boolean): Promise<PortaOneResponse> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (auth) headers.Authorization = `Bearer ${accessToken}`;
    const timeoutMs = opts.timeoutMs ?? 30_000;
    let res: Response;
    try {
      res = await doFetch(`${base}/rest/${method}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new PortaOneError(`O PortaOne não respondeu em ${Math.round(timeoutMs / 1000)} s (${method})`, "Client.Timeout");
      }
      throw err;
    }
    let data: PortaOneResponse;
    try {
      data = await res.json();
    } catch {
      throw new PortaOneError(`Resposta inválida do PortaOne (HTTP ${res.status}) em ${method}`, "Client.InvalidResponse");
    }
    if (data?.faultcode || data?.faultstring) {
      throw new PortaOneError(redact(String(data.faultstring ?? "erro")), String(data.faultcode ?? "Unknown"));
    }
    return data;
  }

  async function login(): Promise<void> {
    const data = await post("Session/login", { login: loginName, ...secret }, false);
    accessToken = data.access_token as string | undefined;
  }

  // Chamadas simultâneas (ex.: várias contas em paralelo) compartilham UM login. Sem isso, cada uma abriria
  // uma sessão e, com credencial errada, várias tentativas falhas de uma vez poderiam bloquear a conta.
  let loginInFlight: Promise<void> | undefined;
  function ensureLogin(): Promise<void> {
    if (accessToken) return Promise.resolve();
    loginInFlight ??= login().finally(() => {
      loginInFlight = undefined;
    });
    return loginInFlight;
  }

  return {
    async call(method, params) {
      await ensureLogin();
      const used = accessToken;
      try {
        return await post(method, params, true);
      } catch (err) {
        if (err instanceof PortaOneError && err.faultcode.startsWith(AUTH_FAULT)) {
          if (accessToken === used) accessToken = undefined; // outra chamada pode já ter renovado a sessão
          await ensureLogin();
          return post(method, params, true);
        }
        throw err;
      }
    },
  };
}
