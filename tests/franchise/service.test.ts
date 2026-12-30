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

describe("createFranchiseService — conta bloqueada por excesso de logins", () => {
  // O PortaBilling devolve outro código de falha quando bloqueia o login: tratar como falha comum (retry a cada 15 s) prolongaria o bloqueio.
  const LOCKED = () => new PortaOneError("You have tried to log in to the system too many times. Please try to log in later.", "Server.Session.login_blocked");

  it("é tratado como credencial recusada: pausa longa, sem insistir a cada 15 s", async () => {
    const { service, calls, advance } = setup({ listError: LOCKED() });
    expect(await service.get()).toMatchObject({ state: "unavailable", kind: "auth" });
    advance(60_000);
    await service.get();
    expect(calls.list).toBe(1);
    advance(10 * 60_000);
    await service.get();
    expect(calls.list).toBe(2);
  });

  it("reconhece o bloqueio pela mensagem mesmo se o código vier diferente", async () => {
    const { service } = setup({ listError: new PortaOneError("You have tried to log in to the system too many times.", "Server.Whatever") });
    expect(await service.get()).toMatchObject({ kind: "auth" });
  });
});

describe("createFranchiseService — maxAgeMs por chamada", () => {
  it("com maxAgeMs menor que o TTL, uma leitura mais velha que isso é refeita (e a mais nova não)", async () => {
    const { service, calls, advance } = setup(); // TTL do serviço: 60 s
    await service.get({ maxAgeMs: 30_000 });
    expect(calls.counters).toHaveLength(3);
    advance(25_000);
    await service.get({ maxAgeMs: 30_000 });
    expect(calls.counters).toHaveLength(3); // 25 s < 30 s: reaproveita
    advance(6_000);
    await service.get({ maxAgeMs: 30_000 });
    expect(calls.counters).toHaveLength(6); // 31 s ≥ 30 s: refaz
    expect(calls.list).toBe(1); // as contas já resolvidas não são listadas de novo
  });

  it("sem maxAgeMs o TTL do serviço continua valendo (o widget não muda)", async () => {
    const { service, calls, advance } = setup();
    await service.get({ maxAgeMs: 30_000 });
    advance(40_000);
    await service.get();
    expect(calls.counters).toHaveLength(3); // sem limite de idade, 40 s ainda está dentro do TTL de 60 s
  });

  it("com maxAgeMs 0 toda chamada refaz, mas chamadas simultâneas compartilham uma consulta", async () => {
    const { service, calls } = setup();
    await service.get({ maxAgeMs: 0 });
    await service.get({ maxAgeMs: 0 });
    expect(calls.counters).toHaveLength(6);
    await Promise.all([service.get({ maxAgeMs: 0 }), service.get({ maxAgeMs: 0 }), service.get({ maxAgeMs: 0 })]);
    expect(calls.counters).toHaveLength(9);
  });

  it("maxAgeMs 0 não fura a pausa de 10 min após credencial recusada", async () => {
    const { service, calls, advance } = setup({ listError: AUTH() });
    await service.get({ maxAgeMs: 0 });
    advance(5 * 60_000);
    await service.get({ maxAgeMs: 0 });
    expect(calls.list).toBe(1);
  });

  it("maxAgeMs 0 não fura a espera curta de 15 s após uma falha comum", async () => {
    const { service, calls, advance } = setup({ listError: new Error("fetch failed") });
    await service.get({ maxAgeMs: 0 });
    advance(5_000);
    await service.get({ maxAgeMs: 0 });
    expect(calls.list).toBe(1);
    advance(11_000);
    await service.get({ maxAgeMs: 0 });
    expect(calls.list).toBe(2);
  });
});

describe("createFranchiseService — refreshKind", () => {
  it("com leitura anterior, credencial recusada marca refreshKind 'auth'", async () => {
    const { service, state, advance } = setup();
    await service.get();
    state.counters = { 1: AUTH(), 2: AUTH(), 3: AUTH() };
    advance(61_000);
    const r = await service.get();
    expect(r.state === "ready" && r.stale && r.refreshKind).toBe("auth");
  });

  it("com leitura anterior, falha comum marca refreshKind 'network'", async () => {
    const { service, state, advance } = setup();
    await service.get();
    state.counters = { 1: new Error("boom"), 2: new Error("boom"), 3: new Error("boom") };
    advance(61_000);
    const r = await service.get();
    expect(r.state === "ready" && r.stale && r.refreshKind).toBe("network");
  });
});

