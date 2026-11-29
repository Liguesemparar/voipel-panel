import { fromApiUtc } from "@/lib/time";

/** `i_service` da voz no PortaBilling (o mesmo que o restante do painel usa para classificar xDRs). */
export const VOICE_SERVICE_ID = 3;

/** A partir de 80% da franquia o card pede atenção; a partir de 95% é crítico; em 100% está esgotada. */
export const WARNING_RATIO = 0.8;
export const CRITICAL_RATIO = 0.95;

export type FranchiseLevel = "ok" | "warning" | "critical" | "exhausted";

/**
 * Contador de volume como devolvido por `Account/get_full_vd_counter_info` (só o que usamos).
 * `used`, `remaining` e `threshold` vêm como texto com unidade ("151.1 minute"); `allocated_amount` é numérico.
 */
export type VdCounter = {
  i_service?: number;
  service_name?: string;
  dg_name?: string;
  used?: string | number | null;
  remaining?: string | number | null;
  threshold?: string | number | null;
  allocated_amount?: number | null;
  period_to?: string | null;
  next_discount_level?: string | null;
  [key: string]: unknown;
};

export type FranchiseUsage = {
  used: number;
  limit: number;
  remaining: number;
  /** used / limit; passa de 1 quando a franquia estoura. */
  ratio: number;
  level: FranchiseLevel;
  unit: string;
  /** Quando o contador zera (a API informa em UTC). */
  periodEnd: Date | null;
  /** O plano bloqueia o serviço quando a franquia acaba. */
  blocksWhenExhausted: boolean;
};

/** "151.1 minute" → 151.1; número puro passa; texto sem número ("unlimited") → null. */
export function parseAmount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function parseUnit(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^-?\d+(?:\.\d+)?\s+(\S+)/);
  return m ? m[1] : null;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function levelFor(ratio: number): FranchiseLevel {
  if (ratio >= 1) return "exhausted";
  if (ratio >= CRITICAL_RATIO) return "critical";
  if (ratio >= WARNING_RATIO) return "warning";
  return "ok";
}

function fromCounter(c: VdCounter): FranchiseUsage | null {
  const limit = c.allocated_amount ?? parseAmount(c.threshold);
  if (limit === null || limit === undefined || !(limit > 0)) return null;

  // `used` existe nas respostas do MR125 mas não na referência; sem ele, deduz de limite − restante.
  const remainingRaw = parseAmount(c.remaining);
  const used = parseAmount(c.used) ?? (remainingRaw !== null ? limit - remainingRaw : null);
  if (used === null) return null;

  const ratio = used / limit;
  return {
    used: round3(used),
    limit,
    remaining: round3(Math.max(limit - used, 0)),
    ratio,
    level: levelFor(ratio),
    unit: parseUnit(c.used) ?? parseUnit(c.threshold) ?? parseUnit(c.remaining) ?? "minute",
    periodEnd: c.period_to ? fromApiUtc(c.period_to) : null,
    blocksWhenExhausted: c.next_discount_level === "Service Blocked",
  };
}

/** Franquia de voz da conta. Com mais de um contador de voz, vale o mais crítico (maior proporção usada). */
export function toFranchiseUsage(counters: VdCounter[]): FranchiseUsage | null {
  const candidates = counters
    .filter((c) => c.i_service === VOICE_SERVICE_ID)
    .map(fromCounter)
    .filter((u): u is FranchiseUsage => u !== null);
  if (candidates.length === 0) return null;
  return candidates.reduce((worst, u) => (u.ratio > worst.ratio ? u : worst));
}
