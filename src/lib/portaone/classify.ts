import type { PoXdr } from "./types";

export type XdrKind = "call_out" | "call_in" | "call_internal" | "adjustment" | "credit" | "other";

const SERVICE_VOICE = 3;
const SERVICE_CREDITS_ADJUSTMENTS = 1;
const FLAG_INBOUND = 8;

/** Regras validadas contra 19 planilhas reais — ver "Classificação dos XDRs" na spec. */
export function classifyXdr(x: PoXdr): XdrKind {
  if (x.i_service === SERVICE_CREDITS_ADJUSTMENTS) {
    const d = x.description ?? "";
    if (d.includes("Manual Charge")) return "adjustment";
    if (d.includes("Manual Credit")) return "credit";
    if (x.charged_amount > 0) return "adjustment";
    if (x.charged_amount < 0) return "credit";
    return "other";
  }
  if (x.i_service !== SERVICE_VOICE) return "other";
  const d = x.description ?? "";
  if (d.includes("VOIP_TO_VOIP")) return "call_internal";
  if (d.startsWith("DID_")) return "call_in";
  if (((x.bit_flags ?? 0) & FLAG_INBOUND) !== 0) return "call_in";
  return "call_out";
}
