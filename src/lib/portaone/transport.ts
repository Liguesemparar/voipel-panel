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
  /**
   * Credencial, ou uma lista delas (a mesma conta com senhas que se alternam). Com lista, o login tenta primeiro a que
   * funcionou por último e só passa para a seguinte quando o portal RECUSA a credencial; falha de rede/portal não troca nada.
   */
  credentials: PortaOneCredentials | PortaOneCredentials[];
  /** Posição (em `credentials`) que se sabe ter funcionado, vinda de fora (ex.: Redis); consultada só quando ainda não se sabe nada. */
  preferred?: () => number | undefined | Promise<number | undefined>;
  /** Avisada quando a credencial em uso muda (ou é descoberta sem dica), para guardar o achado. Falha aqui é ignorada. */
  onActive?: (index: number) => void | Promise<void>;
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
const LOGIN_REFUSED = "Server.Session.auth_failed";

/**
 * Camada HTTP comum a todos os clientes PortaOne: login (token ou senha), reaproveitamento do access token
 * (vale 48 h), relogin em caso de sessão recusada, timeout e erros tipados sem vazar o segredo.
 */
export function createPortaOneTransport(opts: PortaOneTransportOptions): PortaOneTransport {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/+$/, "");
  const list = Array.isArray(opts.credentials) ? opts.credentials : [opts.credentials];
  const secretOf = (c: PortaOneCredentials) => ("token" in c && c.token ? c.token : (c as { password: string }).password);
  const secrets = list.map(secretOf).filter(Boolean);
  let accessToken: string | undefined;
  let active: number | undefined; // posição que funcionou por último (memória deste processo)
  let reported: number | undefined; // o que já foi avisado em `onActive`

  const redact = (s: string) => secrets.reduce((acc, v) => acc.split(v).join("***"), s);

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

  /** Ordem das tentativas: a que se sabe que funciona (memória, depois a dica externa) e, só então, as demais. */
  async function loginOrder(): Promise<number[]> {
    let first = active;
    if (first === undefined && list.length > 1 && opts.preferred) {
      try {
        const hint = await opts.preferred();
        if (hint !== undefined && hint >= 0 && hint < list.length) {
          first = hint;
          reported = hint;
        }
      } catch {
        // dica indisponível: segue a ordem normal
      }
    }
    const all = list.map((_, i) => i);
    return first === undefined ? all : [first, ...all.filter((i) => i !== first)];
  }

  async function login(): Promise<void> {
    let refused: unknown;
    for (const i of await loginOrder()) {
      const { login: loginName, ...secret } = list[i];
      try {
        const data = await post("Session/login", { login: loginName, ...secret }, false);
        accessToken = data.access_token as string | undefined;
        active = i;
        if (reported !== i) {
          reported = i;
          try {
            await opts.onActive?.(i);
          } catch {
            // guardar o achado é só otimização
          }
        }
        return;
      } catch (err) {
        // Só a recusa de credencial leva à próxima; rede, timeout ou erro do portal sobem na hora.
        if (!(err instanceof PortaOneError && err.faultcode.startsWith(LOGIN_REFUSED))) throw err;
        refused ??= err;
      }
    }
    throw refused;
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
