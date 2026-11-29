import { toApiUtc } from "@/lib/time";
import { createPortaOneTransport } from "./transport";
import type { PoCustomer, PoXdr } from "./types";

export { PortaOneError } from "./transport";

export type PortaOneClient = {
  getCustomerList(): Promise<PoCustomer[]>;
  getCustomerInfo(iCustomer: number): Promise<PoCustomer>;
  getXdrs(p: { iCustomer: number; from: Date; to: Date }): Promise<PoXdr[]>;
};

type Options = { baseUrl: string; login: string; token: string; fetch?: typeof fetch; timeoutMs?: number };

const PAGE = 1000;

export function createPortaOneClient(opts: Options): PortaOneClient {
  const { call } = createPortaOneTransport({
    baseUrl: opts.baseUrl,
    credentials: { login: opts.login, token: opts.token },
    fetch: opts.fetch,
    timeoutMs: opts.timeoutMs,
  });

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
