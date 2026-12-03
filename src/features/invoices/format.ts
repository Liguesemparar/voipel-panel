import { DateTime } from "luxon";
import { ZONE } from "@/lib/time";

/** "01/10/2026 a 31/10/2026" a partir do período gravado (fim exclusivo, em UTC). */
export function invoicePeriodLabel(start: Date, end: Date): string {
  const f = (d: DateTime) => d.toFormat("dd/MM/yyyy");
  return `${f(DateTime.fromJSDate(start, { zone: ZONE }))} a ${f(DateTime.fromJSDate(end, { zone: ZONE }).minus({ days: 1 }))}`;
}

/** Vencimento DD/MM/AAAA; conta sem vencimento (pré-pago) vira "—". */
export const dueLabel = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

/** Nome do PDF da conta ("Conta - Cliente - AAAA-MM.pdf"; versões depois da 1ª levam "(vN)"). Mês = mês em que o período começa. */
export function invoiceFilename(clientName: string, periodStart: Date, revision: number): string {
  const month = DateTime.fromJSDate(periodStart, { zone: ZONE }).toFormat("yyyy-MM");
  return `Conta - ${clientName} - ${month}${revision > 1 ? ` (v${revision})` : ""}.pdf`;
}
