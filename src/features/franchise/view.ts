import { formatSaoPaulo } from "@/lib/time";
import type { FranchiseLevel, FranchiseUsage } from "./usage";

export const LEVEL_LABEL: Record<FranchiseLevel, string> = {
  ok: "Dentro do limite",
  warning: "Perto do limite",
  critical: "Quase no limite",
  exhausted: "Franquia esgotada",
};

export type UsageView = {
  /** "151,1 de 630 min" (texto completo, usado como rótulo de acessibilidade) */
  headline: string;
  /** "151,1": o número grande do card. */
  usedLabel: string;
  /** "de 630 min": complemento menor ao lado do número. */
  limitLabel: string;
  /** "24%" (nunca mostra 100% enquanto ainda sobra franquia) */
  percentLabel: string;
  /** 0–100 para a barra de progresso (limitado a 100 mesmo se a franquia estourar). */
  barValue: number;
  remainingLabel: string;
  levelLabel: string;
  /** "Renova em 30/11 às 20:00" (horário de Brasília) */
  renewalLabel: string | null;
  blockLabel: string | null;
};

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const unitLabel = (unit: string) => (unit === "minute" ? "min" : unit);

/** Textos do card de uma conta. Puro: toda a formatação fica aqui para ser testada sem renderizar nada. */
export function describeUsage(u: FranchiseUsage): UsageView {
  const unit = unitLabel(u.unit);
  const rounded = Math.round(u.ratio * 100);
  const percent = u.ratio < 1 ? Math.min(rounded, 99) : rounded;

  let remainingLabel: string;
  if (u.used > u.limit) remainingLabel = `Excedeu em ${number.format(u.used - u.limit)} ${unit}`;
  else if (u.remaining === 0) remainingLabel = `Sem ${u.unit === "minute" ? "minutos" : "saldo"} restantes`;
  else remainingLabel = `Restam ${number.format(u.remaining)} ${unit}`;

  let renewalLabel: string | null = null;
  if (u.periodEnd) {
    const sp = formatSaoPaulo(u.periodEnd); // dd/MM/yyyy HH:mm:ss
    renewalLabel = `Renova em ${sp.slice(0, 5)} às ${sp.slice(11, 16)}`;
  }

  return {
    headline: `${number.format(u.used)} de ${number.format(u.limit)} ${unit}`,
    usedLabel: number.format(u.used),
    limitLabel: `de ${number.format(u.limit)} ${unit}`,
    percentLabel: `${percent}%`,
    barValue: Math.min(u.ratio * 100, 100),
    remainingLabel,
    levelLabel: LEVEL_LABEL[u.level],
    renewalLabel,
    blockLabel: u.blocksWhenExhausted ? "O serviço bloqueia ao esgotar" : null,
  };
}
