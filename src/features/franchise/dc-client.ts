import { createPortaOneTransport, type PortaOneTransportOptions } from "@/lib/portaone/transport";
import type { VdCounter } from "./usage";

export type DcAccount = { iAccount: number; id: string };

export type DcClient = {
  /** Todas as contas do cliente do login (`id` é o nome da linha, ex.: "linha-a-sip"). */
  listAccounts(): Promise<DcAccount[]>;
  /** Contadores de volume (franquias) da conta. */
  getVdCounters(iAccount: number): Promise<VdCounter[]>;
};

const PAGE = 500;

/**
 * Cliente do portal DC (PortaBilling, realm Customer, porta 8444). Só leitura de contas e contadores de franquia:
 * este portal NÃO é usado para xDRs. Os parâmetros de `get_full_vd_counter_info` são os validados no portal real
 * (o campo `used` veio nessa combinação).
 */
export function createDcClient(opts: PortaOneTransportOptions): DcClient {
  const { call } = createPortaOneTransport(opts);

  return {
    async listAccounts() {
      const all: DcAccount[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const d = await call("Account/get_account_list", { limit: PAGE, offset });
        const page = (d.account_list ?? []) as { i_account: number; id: string }[];
        all.push(...page.map((a) => ({ iAccount: a.i_account, id: a.id })));
        if (page.length < PAGE) return all;
      }
    },
    async getVdCounters(iAccount) {
      const d = await call("Account/get_full_vd_counter_info", {
        i_account: iAccount,
        separate_units: 1,
        with_discount_info: 1,
        with_service_pool_info: 1,
      });
      return (d.counter_list ?? []) as VdCounter[];
    },
  };
}
