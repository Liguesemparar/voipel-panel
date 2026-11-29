export type Call = { url: string; headers: Record<string, string>; body: { params: Record<string, unknown> } };

/**
 * PortaOne falso para testes: responde `Session/login` com um JWT sequencial e delega os demais métodos
 * ao `handler`, que devolve o payload JSON (inclusive `{ faultcode, faultstring }` para simular erros).
 */
export function fakePortaOne(
  handler: (method: string, params: Record<string, unknown>, call: Call, n: number) => unknown,
  /** Payload de `Session/login`; por padrão devolve um JWT sequencial. */
  loginPayload?: (n: number) => unknown,
) {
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
      payload = loginPayload ? loginPayload(loginCount) : { access_token: `jwt-${loginCount}`, refresh_token: "r", expires_in: 172800 };
    } else {
      payload = handler(method, body.params, call, calls.length);
    }
    return new Response(JSON.stringify(payload), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchFn, calls, logins: () => loginCount };
}
