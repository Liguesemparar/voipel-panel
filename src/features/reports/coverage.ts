import type { Period } from "@/lib/time";

/** Locais cujo histórico sincronizado começa depois do início do período (o preview pode estar incompleto). */
export function partialCoverage(period: Period, locations: { name: string; firstSyncedFrom: Date | null }[]): string[] {
  return locations
    .filter((l) => l.firstSyncedFrom !== null && l.firstSyncedFrom.getTime() > period.startsAt.getTime())
    .map((l) => l.name);
}
