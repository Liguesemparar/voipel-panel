import { describe, expect, it } from "vitest";
import { createDcClient } from "@/features/franchise/dc-client";
import { fakePortaOne } from "../portaone/fake";

const opts = (fetchFn: typeof fetch) => ({ baseUrl: "https://dc.example:8444", credentials: { login: "L", password: "P" }, fetch: fetchFn });

describe("createDcClient", () => {
  it("listAccounts pagina Account/get_account_list até a página curta", async () => {
    const page = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ i_account: from + i, id: `linha-${from + i}-sip` }));
    const { fetchFn, calls } = fakePortaOne((_m, params) => ({ account_list: params.offset === 0 ? page(500, 0) : page(3, 500) }));
    const list = await createDcClient(opts(fetchFn)).listAccounts();
    expect(list).toHaveLength(503);
    expect(list[0]).toEqual({ iAccount: 0, id: "linha-0-sip" });
    const listCalls = calls.filter((c) => c.url.endsWith("Account/get_account_list"));
    expect(listCalls.map((c) => c.body.params)).toEqual([
      { limit: 500, offset: 0 },
      { limit: 500, offset: 500 },
    ]);
  });

  it("getVdCounters consulta Account/get_full_vd_counter_info com os parâmetros validados no portal", async () => {
    const counter = { i_service: 3, used: "151.1 minute", allocated_amount: 630 };
    const { fetchFn, calls } = fakePortaOne(() => ({ counter_list: [counter] }));
    const out = await createDcClient(opts(fetchFn)).getVdCounters(42);
    expect(out).toEqual([counter]);
    const call = calls.find((c) => c.url.endsWith("Account/get_full_vd_counter_info"))!;
    expect(call.body.params).toEqual({ i_account: 42, separate_units: 1, with_discount_info: 1, with_service_pool_info: 1 });
  });

  it("getVdCounters devolve lista vazia quando a conta não tem contadores", async () => {
    const { fetchFn } = fakePortaOne(() => ({}));
    expect(await createDcClient(opts(fetchFn)).getVdCounters(7)).toEqual([]);
  });
});
