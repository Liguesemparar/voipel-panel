import { toApiUtc } from "@/lib/time";
import type { PoCustomer, PoXdr } from "./types";

export class PortaOneError extends Error {
  readonly faultcode: string;
  constructor(message: string, faultcode: string) {
    super(message);
    this.name = "PortaOneError";
    this.faultcode = faultcode;
  }
}

export type PortaOneClient = {
  getCustomerList(): Promise<PoCustomer[]>;
  getCustomerInfo(iCustomer: number): Promise<PoCustomer>;
  getXdrs(p: { iCustomer: number; from: Date; to: Date }): Promise<PoXdr[]>;
};

type Options = { baseUrl: string; login: string; token: string; fetch?: typeof fetch; timeoutMs?: number };

const PAGE = 1000;
const AUTH_FAULT = "Client.Session.check_auth";

export function createPortaOneClient(opts: Options): PortaOneClient {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/+$/, "");
  let accessToken: string | undefined;

  const redact = (s: string) => s.split(opts.token).join("***");

  async function post(method: string, params: unknown, auth: boolean): Promise<any> {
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
    let data: any;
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
    const data = await post("Session/login", { login: opts.login, token: opts.token }, false);
    accessToken = data.access_token;
  }

  async function call(method: string, params: unknown): Promise<any> {
    if (!accessToken) await login();
    try {
      return await post(method, params, true);
    } catch (err) {
      if (err instanceof PortaOneError && err.faultcode.startsWith(AUTH_FAULT)) {
        await login();
        return post(method, params, true);
      }
      throw err;
    }
  }

  return {
    async getCustomerList() {
      const d = await call("Customer/get_customer_list", { limit: 5000 });
      return d.customer_list as PoCustomer[];
    },
    async getCustomerInfo(iCustomer) {
      const d = await call("Customer/get_customer_info", { i_customer: iCustomer });
      return d.customer_info as PoCustomer;
    },
    async getXdrs({ iCustomer, from, to }) {
      const all: PoXdr[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const d = await call("Customer/get_customer_xdrs", {
          i_customer: iCustomer,
          from_date: toApiUtc(from),
          to_date: toApiUtc(to),
          limit: PAGE,
          offset,
        });
        const page = d.xdr_list as PoXdr[];
        all.push(...page);
        if (page.length < PAGE) return all;
      }
    },
  };
}
