import { describe, expect, it } from "vitest";
import { createPortaOneClient, PortaOneError } from "@/lib/portaone/client";

type Call = { url: string; headers: Record<string, string>; body: any };

function fakePortaOne(handler: (method: string, params: any, call: Call, n: number) => unknown) {
  const calls: Call[] = [];
  let loginCount = 0;
  const fetchFn = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body ?? "{}"));
    const call = { url, headers: init.headers as Record<string, string>, body };
    calls.push(call);
    const method = url.split("/rest/")[1];
    let payload: unknown;
    if (method === "Session/login") {
      loginCount += 1;
      payload = { access_token: `jwt-${loginCount}`, refresh_token: "r", expires_in: 172800 };
    } else {
      payload = handler(method, body.params, call, calls.length);
    }
    return new Response(JSON.stringify(payload), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchFn, calls, logins: () => loginCount };
}

const opts = (fetchFn: typeof fetch) => ({
  baseUrl: "https://po.example:8442",
  login: "LOGIN",
  token: "SECRET-TOKEN",
  fetch: fetchFn,
});

describe("autenticação", () => {
  it("faz login com login+token e reutiliza o access_token", async () => {
    const { fetchFn, calls, logins } = fakePortaOne(() => ({ customer_list: [] }));
    const po = createPortaOneClient(opts(fetchFn));
    await po.getCustomerList();
    await po.getCustomerList();
    expect(logins()).toBe(1);
    expect(calls[0].url).toBe("https://po.example:8442/rest/Session/login");
    expect(calls[0].body).toEqual({ params: { login: "LOGIN", token: "SECRET-TOKEN" } });
    expect(calls[1].headers.Authorization).toBe("Bearer jwt-1");
    expect(calls[2].headers.Authorization).toBe("Bearer jwt-1");
  });

  it("relogina uma vez quando o access token é recusado e repete a chamada", async () => {
    let first = true;
    const { fetchFn, logins } = fakePortaOne(() => {
      if (first) {
        first = false;
        return { faultstring: "expired", faultcode: "Client.Session.check_auth.failed_to_process_access_token" };
      }
      return { customer_list: [{ i_customer: 1, name: "A", balance: 0 }] };
    });
    const po = createPortaOneClient(opts(fetchFn));
    const list = await po.getCustomerList();
    expect(list).toHaveLength(1);
    expect(logins()).toBe(2);
  });

  it("segunda falha de autenticação vira PortaOneError com faultcode", async () => {
    const { fetchFn } = fakePortaOne(() => ({
      faultstring: "nope",
      faultcode: "Client.Session.check_auth.failed_to_process_access_token",
    }));
    const po = createPortaOneClient(opts(fetchFn));
    await expect(po.getCustomerList()).rejects.toMatchObject({
      name: "PortaOneError",
      faultcode: "Client.Session.check_auth.failed_to_process_access_token",
    });
  });

  it("nunca coloca o token na mensagem de erro", async () => {
    const { fetchFn } = fakePortaOne(() => ({ faultstring: "boom SECRET-TOKEN", faultcode: "Server.X" }));
    const po = createPortaOneClient(opts(fetchFn));
    const err = await po.getCustomerList().catch((e) => e);
    expect(err).toBeInstanceOf(PortaOneError);
    expect(err.message).not.toContain("SECRET-TOKEN");
  });
});

describe("leitura de dados", () => {
  it("getCustomerInfo lê customer_info", async () => {
    const { fetchFn, calls } = fakePortaOne(() => ({ customer_info: { i_customer: 7, name: "X", balance: -64.56 } }));
    const info = await createPortaOneClient(opts(fetchFn)).getCustomerInfo(7);
    expect(info.balance).toBe(-64.56);
    expect(calls.at(-1)!.body.params).toEqual({ i_customer: 7 });
  });

  it("getXdrs pagina até a página curta e envia datas em UTC sem show_unsuccessful", async () => {
    const page = (n: number, start: number) =>
      Array.from({ length: n }, (_, i) => ({ i_xdr: start + i, i_customer: 1, i_service: 3, connect_time: "x", charged_amount: 0 }));
    const { fetchFn, calls } = fakePortaOne((_m, params) =>
      params.offset === 0 ? { xdr_list: page(1000, 0) } : { xdr_list: page(5, 1000) },
    );
    const xdrs = await createPortaOneClient(opts(fetchFn)).getXdrs({
      iCustomer: 1,
      from: new Date("2026-10-26T03:00:00Z"),
      to: new Date("2026-11-26T03:00:00Z"),
    });
    expect(xdrs).toHaveLength(1005);
    const xdrCalls = calls.filter((c) => c.url.endsWith("Customer/get_customer_xdrs"));
    expect(xdrCalls).toHaveLength(2);
    expect(xdrCalls[0].body.params).toMatchObject({
      i_customer: 1,
      from_date: "2026-10-26 03:00:00",
      to_date: "2026-11-26 03:00:00",
      limit: 1000,
      offset: 0,
    });
    expect(xdrCalls[1].body.params.offset).toBe(1000);
    expect(xdrCalls[0].body.params).not.toHaveProperty("show_unsuccessful");
  });

  it("requisição que não responde estoura o timeout e vira PortaOneError", async () => {
    const hang = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      })) as unknown as typeof fetch;
    const po = createPortaOneClient({ ...opts(hang), timeoutMs: 30 });
    await expect(po.getCustomerList()).rejects.toMatchObject({ name: "PortaOneError", faultcode: "Client.Timeout" });
  });
});
