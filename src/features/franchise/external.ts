import type { JsonCache } from "@/lib/json-cache";
import type { FranchiseResult } from "./service";
import type { SnapshotLine, SnapshotStore } from "./snapshots";
import type { FranchiseLevel, FranchiseUsage } from "./usage";

/** Por quanto tempo uma resposta vale no cache compartilhado (Redis): limita as consultas ao portal. */
export const FRANCHISE_API_TTL_SECONDS = 30;
const CACHE_KEY = "franchise:v1";
/**
 * Marca no cache compartilhado: o portal recusou o login. Enquanto existir, nenhuma instância tenta logar de novo
 * (o PortaBilling bloqueia a conta após várias senhas erradas, e aqui o PBX gera tráfego contínuo).
 */
const AUTH_PAUSED_KEY = "franchise:auth-paused";
const AUTH_PAUSE_SECONDS = 10 * 60;

/**
 * Uma linha da resposta da API externa. Os números só existem quando `status === "ok"`.
 * `external`: `true` = lido do PortaOne (ao vivo ou do cache de 30 s); `false` = dado salvo localmente (fallback).
 */
export type FranchiseApiLine = {
  account: string;
  status: "ok" | "no-franchise" | "not-found" | "unavailable";
  external: boolean;
  /** Quando o dado foi lido do portal (ISO); `null` se não há dado. */
  fetched_at: string | null;
  unit?: string;
  used?: number;
  limit?: number;
  remaining?: number;
  /** used / limit em %, com 1 casa decimal (passa de 100 se a franquia estourar). */
  percent?: number;
  level?: FranchiseLevel;
  exhausted?: boolean;
  blocks_when_exhausted?: boolean;
  period_end?: string | null;
};

export type FranchiseApiBody = {
  /** Todas as linhas vieram do PortaOne. */
  external: boolean;
  /** A leitura mais antiga entre as linhas com dado. */
  fetched_at: string | null;
  accounts: FranchiseApiLine[];
};

type Options = {
  /** Contas configuradas, na ordem em que saem na resposta. */
  accounts: string[];
  /** Leitura do portal; `maxAgeMs` é a idade máxima aceita para reaproveitar uma leitura em memória. */
  live: (maxAgeMs: number) => Promise<FranchiseResult>;
  snapshots: SnapshotStore;
  cache?: JsonCache;
  ttlSeconds?: number;
  now?: () => number;
  /**
   * Identifica as credenciais em uso (impressão, nunca a senha). A pausa após login recusado vale só para elas: quem
   * troca as senhas nas variáveis de ambiente não fica preso à recusa das antigas.
   */
  credentialScope?: string;
};

/** % com 1 casa; só chega a 100 quando a franquia de fato esgotou (629,8 de 630 mostra 99,9, não 100). */
function percentOf(ratio: number): number {
  const rounded = Math.round(ratio * 1000) / 10;
  return ratio < 1 ? Math.min(rounded, 99.9) : rounded;
}

function usageLine(account: string, usage: FranchiseUsage, fetchedAt: Date, external: boolean): FranchiseApiLine {
  return {
    account,
    status: "ok",
    external,
    fetched_at: fetchedAt.toISOString(),
    unit: usage.unit,
    used: usage.used,
    limit: usage.limit,
    remaining: usage.remaining,
    percent: percentOf(usage.ratio),
    level: usage.level,
    exhausted: usage.level === "exhausted",
    blocks_when_exhausted: usage.blocksWhenExhausted,
    period_end: usage.periodEnd ? usage.periodEnd.toISOString() : null,
  };
}

/**
 * Franquia das linhas para a API externa (consumida pelo PBX): cache compartilhado de 30 s → PortaOne ao vivo →
 * última leitura boa salva no banco, linha por linha. Nunca lança por causa do cache ou do banco; `null` = nada disponível.
 */
export function createExternalFranchise(opts: Options) {
  const ttlSeconds = opts.ttlSeconds ?? FRANCHISE_API_TTL_SECONDS;
  const now = opts.now ?? Date.now;
  const pauseKey = opts.credentialScope ? `${AUTH_PAUSED_KEY}:${opts.credentialScope}` : AUTH_PAUSED_KEY;

  async function build(): Promise<{ body: FranchiseApiBody; cacheTtl: number } | null> {
    let result: FranchiseResult | undefined;
    if (await opts.cache?.get<boolean>(pauseKey)) {
      result = { state: "unavailable", kind: "auth", message: "Login do portal recusado; tentativas em pausa." };
    } else {
      try {
        result = await opts.live(ttlSeconds * 1000);
      } catch {
        result = undefined; // o serviço não deveria lançar; se lançar, vale o fallback
      }
      const refused =
        (result?.state === "unavailable" && result.kind === "auth") ||
        (result?.state === "ready" && result.stale && result.refreshKind === "auth");
      if (refused) await opts.cache?.set(pauseKey, true, AUTH_PAUSE_SECONDS);
    }
    // Resultado "stale" são valores antigos em memória: o snapshot do banco é a fonte única de fallback.
    const live = result?.state === "ready" && !result.stale ? result : undefined;
    const liveByAccount = new Map((live?.accounts ?? []).map((a) => [a.account, a]));

    const needFallback = opts.accounts.filter((acc) => {
      const l = liveByAccount.get(acc);
      return !l || l.status === "error";
    });
    let fallback = new Map<string, SnapshotLine>();
    if (needFallback.length > 0) {
      try {
        fallback = await opts.snapshots.load(needFallback);
      } catch {
        // sem snapshot
      }
    }

    const lines = opts.accounts.map((account): FranchiseApiLine => {
      const l = liveByAccount.get(account);
      if (live && l?.status === "ok") return usageLine(account, l.usage, live.fetchedAt, true);
      if (live && l && (l.status === "no-franchise" || l.status === "not-found")) {
        return { account, status: l.status, external: true, fetched_at: live.fetchedAt.toISOString() };
      }
      const s = fallback.get(account);
      // Se o período do snapshot já virou, o contador zerou: aquele consumo não vale mais (melhor "sem dado" que um número errado).
      const periodOver = s?.usage.periodEnd && s.usage.periodEnd.getTime() <= now();
      if (s && !periodOver) return usageLine(account, s.usage, s.fetchedAt, false);
      return { account, status: "unavailable", external: false, fetched_at: null };
    });

    if (lines.every((l) => l.status === "unavailable")) return null;

    if (live) {
      const toSave = opts.accounts.flatMap((account): SnapshotLine[] => {
        const l = liveByAccount.get(account);
        return l?.status === "ok" ? [{ account, usage: l.usage, fetchedAt: live.fetchedAt }] : [];
      });
      try {
        await opts.snapshots.save(toSave);
      } catch {
        // o fallback fica um pouco mais velho; a resposta de agora não depende disso
      }
    }

    const dated = lines.map((l) => l.fetched_at).filter((d): d is string => d !== null).sort();
    const body: FranchiseApiBody = {
      external: lines.every((l) => l.external),
      fetched_at: dated[0] ?? null,
      accounts: lines,
    };
    // O cache expira junto com a leitura (30 s contados desde que ela foi feita); sem leitura ao vivo, TTL cheio.
    const cacheTtl = live ? Math.max(1, ttlSeconds - Math.floor((now() - live.fetchedAt.getTime()) / 1000)) : ttlSeconds;
    return { body, cacheTtl };
  }

  async function run(): Promise<FranchiseApiBody | null> {
    const hit = await opts.cache?.get<FranchiseApiBody>(CACHE_KEY);
    if (hit && Array.isArray(hit.accounts)) return hit;
    const built = await build();
    if (!built) return null;
    await opts.cache?.set(CACHE_KEY, built.body, built.cacheTtl);
    return built.body;
  }

  let inFlight: Promise<FranchiseApiBody | null> | undefined;
  return {
    get(): Promise<FranchiseApiBody | null> {
      inFlight ??= run().finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    },
  };
}

export type ExternalFranchise = ReturnType<typeof createExternalFranchise>;
