import { describe, expect, it } from "vitest";
import { partialCoverage } from "@/features/reports/coverage";
import { periodStartingIn } from "@/lib/time";

const period = periodStartingIn(2026, 10, 26); // 26/10 03:00Z → 26/11 03:00Z

describe("partialCoverage", () => {
  it("lista os locais cujo histórico sincronizado começa depois do início do período", () => {
    const names = partialCoverage(period, [
      { name: "Novo", firstSyncedFrom: new Date("2026-10-28T15:00:00Z") },
      { name: "Antigo", firstSyncedFrom: new Date("2026-10-01T00:00:00Z") },
      { name: "Sem data", firstSyncedFrom: null },
    ]);
    expect(names).toEqual(["Novo"]);
  });

  it("início exatamente igual ao do período conta como coberto", () => {
    expect(partialCoverage(period, [{ name: "A", firstSyncedFrom: period.startsAt }])).toEqual([]);
  });
});
