import { describe, expect, it } from "vitest";
import type { DcClient } from "@/features/franchise/dc-client";
import { createFranchiseService } from "@/features/franchise/service";
import type { VdCounter } from "@/features/franchise/usage";
import { PortaOneError } from "@/lib/portaone/transport";

const voice = (used: number, limit = 630): VdCounter => ({
  i_service: 3,
  used: `${used} minute`,
  remaining: `${limit - used} minute`,
  threshold: `${limit} minute`,
  allocated_amount: limit,
  period_to: "2026-11-30 23:00:00",
});

type Setup = {
  accounts?: { iAccount: number; id: string }[];
  counters?: Record<number, VdCounter[] | Error>;
  listError?: Error;
};

/** Cliente DC falso que conta as chamadas. */
function fakeClient(s: Setup = {}) {
  const calls = { list: 0, counters: [] as number[] };
  const state = {
    accounts: s.accounts ?? [
      { iAccount: 1, id: "linha-a-sip" },
      { iAccount: 2, id: "linha-b-sip" },
      { iAccount: 3, id: "linha-c-sip" },
      { iAccount: 9, id: "linha-a-sip_CANCEL[10-2025]" },
    ],
    counters: s.counters ?? { 1: [voice(151.1)], 2: [voice(0, 420)], 3: [voice(600)] },
    listError: s.listError,
  };
  const client: DcClient = {
    async listAccounts() {
      calls.list += 1;
      if (state.listError) throw state.listError;
      return state.accounts;
    },
    async getVdCounters(iAccount) {
      calls.counters.push(iAccount);
      const r = state.counters[iAccount] ?? [];
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return { client, calls, state };
}

function setup(s: Setup = {}, accounts = ["linha-a-sip", "linha-b-sip", "linha-c-sip"]) {
  const f = fakeClient(s);
  let t = 1_000_000;
  const service = createFranchiseService({ client: f.client, accounts, now: () => t });
  return { ...f, service, advance: (ms: number) => (t += ms) };
}

const AUTH = () => new PortaOneError("The login or password is incorrect.", "Server.Session.auth_failed");

describe("createFranchiseService", () => {
  it("resolve as contas pelo id exato (ignora a versão _CANCEL) e mantém a ordem configurada", async () => {
    const { service, calls } = setup();
    const r = await service.get();
    expect(r.state).toBe("ready");
    if (r.state !== "ready") return;
    expect(r.accounts.map((a) => a.account)).toEqual(["linha-a-sip", "linha-b-sip", "linha-c-sip"]);
    expect(r.accounts.map((a) => a.status)).toEqual(["ok", "ok", "ok"]);
    expect(calls.counters.sort()).toEqual([1, 2, 3]); // nunca consulta a conta 9 (_CANCEL)
    const a = r.accounts[0];
    expect(a.status === "ok" && a.usage.used).toBe(151.1);
    expect(r.stale).toBe(false);
  });

  it("serve do cache dentro do TTL e só relê depois dele, sem listar as contas de novo", async () => {
    const { service, calls, advance } = setup();
    await service.get();
    await service.get();
    expect(calls.counters).toHaveLength(3);
    advance(59_000);
    await service.get();
    expect(calls.counters).toHaveLength(3);
    advance(2_000);
    await service.get();
    expect(calls.counters).toHaveLength(6);
    expect(calls.list).toBe(1);
  });

  it("acessos simultâneos compartilham uma única atualização", async () => {
    const { service, calls } = setup();
    await Promise.all([service.get(), service.get(), service.get()]);
    expect(calls.list).toBe(1);
    expect(calls.counters).toHaveLength(3);
  });

  it("conta ausente no portal vira 'not-found' e é procurada de novo na próxima atualização", async () => {
    const { service, calls, state, advance } = setup({ accounts: [{ iAccount: 1, id: "linha-a-sip" }, { iAccount: 2, id: "linha-b-sip" }] });
    const r = await service.get();
    expect(r.state === "ready" && r.accounts.map((a) => a.status)).toEqual(["ok", "ok", "not-found"]);
    state.accounts.push({ iAccount: 3, id: "linha-c-sip" });
    advance(61_000);
    const r2 = await service.get();
    expect(r2.state === "ready" && r2.accounts.map((a) => a.status)).toEqual(["ok", "ok", "ok"]);
    expect(calls.list).toBe(2);
  });

  it("conta sem contador de voz com limite vira 'no-franchise'", async () => {
    const { service } = setup({ counters: { 1: [voice(10)], 2: [], 3: [{ i_service: 5, used: "1 minute", allocated_amount: 5 }] } });
    const r = await service.get();
    expect(r.state === "ready" && r.accounts.map((a) => a.status)).toEqual(["ok", "no-franchise", "no-franchise"]);
  });

  it("falha numa conta não derruba as outras", async () => {
    const { service } = setup({ counters: { 1: [voice(10)], 2: new Error("timeout"), 3: [voice(20)] } });
    const r = await service.get();
    expect(r.state).toBe("ready");
    if (r.state !== "ready") return;
    expect(r.accounts.map((a) => a.status)).toEqual(["ok", "error", "ok"]);
    const bad = r.accounts[1];
    expect(bad.status === "error" && bad.message).toContain("timeout");
  });

  it("sem nenhum dado anterior, falha geral vira 'unavailable' e não martela o portal", async () => {
    const { service, calls, advance } = setup({ listError: new Error("fetch failed") });
    const r = await service.get();
    expect(r).toMatchObject({ state: "unavailable", kind: "network" });
    await service.get();
    expect(calls.list).toBe(1); // cache de erro curto
    advance(16_000);
    await service.get();
    expect(calls.list).toBe(2);
  });

  it("com dado anterior, falha na atualização devolve o último valor marcado como defasado", async () => {
    const { service, state, advance } = setup();
    await service.get();
    state.counters = { 1: new Error("boom"), 2: new Error("boom"), 3: new Error("boom") };
    advance(61_000);
    const r = await service.get();
    expect(r.state).toBe("ready");
    if (r.state !== "ready") return;
    expect(r.stale).toBe(true);
    expect(r.refreshError).toContain("boom");
    expect(r.accounts.map((a) => a.status)).toEqual(["ok", "ok", "ok"]); // valores antigos preservados
  });

  it("credencial recusada pausa as tentativas por bastante tempo (evita bloquear a conta)", async () => {
    const { service, calls, advance } = setup({ listError: AUTH() });
    const r = await service.get();
    expect(r).toMatchObject({ state: "unavailable", kind: "auth" });
    advance(5 * 60_000);
    await service.get();
    expect(calls.list).toBe(1); // ainda em pausa
    advance(6 * 60_000);
    await service.get();
    expect(calls.list).toBe(2);
  });
});
