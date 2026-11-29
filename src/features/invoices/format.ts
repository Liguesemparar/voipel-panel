import { DateTime } from "luxon";
import { ZONE } from "@/lib/time";

/** "01/10/2026 a 31/10/2026" a partir do período gravado (fim exclusivo, em UTC). */
export function invoicePeriodLabel(start: Date, end: Date): string {
  const f = (d: DateTime) => d.toFormat("dd/MM/yyyy");
  return `${f(DateTime.fromJSDate(start, { zone: ZONE }))} a ${f(DateTime.fromJSDate(end, { zone: ZONE }).minus({ days: 1 }))}`;
}

export const dueLabel = (iso: string) => iso.split("-").reverse().join("/");
