import { PortaOneError } from "@/lib/portaone/transport";
import type { DcClient } from "./dc-client";
import { toFranchiseUsage, type FranchiseUsage } from "./usage";

export type AccountUsage =
  | { account: string; status: "ok"; usage: FranchiseUsage }
  /** A conta existe, mas não tem contador de voz com limite. */
  | { account: string; status: "no-franchise" }
  /** O id configurado não existe no portal. */
  | { account: string; status: "not-found" }
  | { account: string; status: "error"; message: string };

export type FranchiseResult =
  | {
      state: "ready";
      accounts: AccountUsage[];
      fetchedAt: Date;
      /** A atualização mais recente falhou; estes são os últimos valores bons. */
      stale: boolean;
      refreshError?: string;
      /** Por que a atualização falhou: `auth` = credencial recusada; `network` = qualquer outra falha. */
      refreshKind?: "auth" | "network";
    }
  /** Nenhum dado disponível: `auth` = credencial recusada; `network` = qualquer outra falha. */
  | { state: "unavailable"; kind: "auth" | "network"; message: string };

type Options = {
  client: DcClient;
  accounts: string[];
  /** Quanto tempo uma leitura boa vale (a home recarrega a cada visita; o portal não precisa ser consultado todas as vezes). */
  ttlMs?: number;
  /** Espera antes de tentar de novo depois de uma falha comum. */
  errorTtlMs?: number;
  /** Espera depois de credencial recusada: o PortaBilling bloqueia o login após várias tentativas erradas. */
  authBackoffMs?: number;
  now?: () => number;
};

/** Credencial recusada OU conta bloqueada por excesso de tentativas ("too many times"): em ambos, insistir só piora. */
const isAuthFault = (err: unknown) =>
  err instanceof PortaOneError && (err.faultcode.startsWith("Server.Session.auth_failed") || /too many times/i.test(err.message));
const describe = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

/**
 * Lê a franquia de voz de um conjunto fixo de contas do portal DC, com cache em memória:
 * leituras simultâneas compartilham uma única atualização, falha de uma conta não derruba as outras, falha geral
 * devolve o último valor bom (marcado como defasado) e credencial recusada pausa as tentativas por bastante tempo.
 */
export function createFranchiseService(opts: Options) {
  const ttlMs = opts.ttlMs ?? 60_000;
  const errorTtlMs = opts.errorTtlMs ?? 15_000;
  const authBackoffMs = opts.authBackoffMs ?? 10 * 60_000;
  const now = opts.now ?? Date.now;

  const ids = new Map<string, number>(); // id da conta → i_account (estável; só consulta a lista quando falta resolver algum)
  let cache: { value: FranchiseResult; expiresAt: number } | undefined;
  let lastGood: Extract<FranchiseResult, { state: "ready" }> | undefined;
  let inFlight: Promise<FranchiseResult> | undefined;

  async function load(): Promise<Extract<FranchiseResult, { state: "ready" }>> {
    if (opts.accounts.some((a) => !ids.has(a))) {
      for (const acc of await opts.client.listAccounts()) {
        if (opts.accounts.includes(acc.id)) ids.set(acc.id, acc.iAccount);
      }
    }

    const errors: unknown[] = [];
    const accounts = await Promise.all(
      opts.accounts.map(async (account): Promise<AccountUsage> => {
        const iAccount = ids.get(account);
        if (iAccount === undefined) return { account, status: "not-found" };
        try {
          const usage = toFranchiseUsage(await opts.client.getVdCounters(iAccount));
          return usage ? { account, status: "ok", usage } : { account, status: "no-franchise" };
        } catch (err) {
          errors.push(err);
          return { account, status: "error", message: describe(err) };
        }
      }),
    );

    // Se TODAS as contas consultadas falharam, é falha geral (rede, credencial…) e não de uma conta só.
    const attempted = accounts.filter((a) => a.status !== "not-found");
    if (attempted.length > 0 && attempted.every((a) => a.status === "error")) throw errors[0];

    return { state: "ready", accounts, fetchedAt: new Date(now()), stale: false };
  }

  async function refresh(): Promise<FranchiseResult> {
    try {
      const value = await load();
      lastGood = value;
      cache = { value, expiresAt: now() + ttlMs };
      return value;
    } catch (err) {
      const auth = isAuthFault(err);
      const message = describe(err);
      const value: FranchiseResult = lastGood
        ? { ...lastGood, stale: true, refreshError: message, refreshKind: auth ? "auth" : "network" }
        : { state: "unavailable", kind: auth ? "auth" : "network", message };
      cache = { value, expiresAt: now() + (auth ? authBackoffMs : errorTtlMs) };
      return value;
    }
  }

  /** Leitura boa só vale enquanto for mais nova que `maxAgeMs`; resultados de falha seguem o próprio prazo (pausas acima). */
  const isFreshEnough = (value: FranchiseResult, maxAgeMs: number) =>
    value.state !== "ready" || value.stale || now() - value.fetchedAt.getTime() < maxAgeMs;

  return {
    /**
     * `maxAgeMs`: idade máxima aceita para reaproveitar uma leitura boa em cache (padrão: a que o TTL permitir).
     * Serve a quem precisa de dado mais fresco que o widget; não fura as pausas depois de uma falha.
     */
    get(opts: { maxAgeMs?: number } = {}): Promise<FranchiseResult> {
      if (cache && now() < cache.expiresAt && isFreshEnough(cache.value, opts.maxAgeMs ?? Infinity)) {
        return Promise.resolve(cache.value);
      }
      inFlight ??= refresh().finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    },
  };
}

export type FranchiseService = ReturnType<typeof createFranchiseService>;
