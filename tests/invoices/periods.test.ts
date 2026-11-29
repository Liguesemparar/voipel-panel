import { describe, expect, it } from "vitest";
import { closedPeriods, INVOICE_GENERATE_AFTER_HOURS, INVOICE_LOOKBACK_DAYS, periodsDueForGeneration, recentPeriods } from "@/features/invoices/periods";

describe("closedPeriods", () => {
  it("devolve os períodos já encerrados, do mais recente para o mais antigo", () => {
    const r = closedPeriods(new Date("2026-11-28T15:00:00Z"), 1, 3);
    expect(r.map((p) => [p.year, p.month, p.label])).toEqual([
      [2026, 10, "01/10/2026 a 31/10/2026"],
      [2026, 9, "01/09/2026 a 30/09/2026"],
      [2026, 8, "01/08/2026 a 31/08/2026"],
    ]);
  });

  it("período cortado no dia 26: em 28/11 o último fechado é 26/10 a 25/11", () => {
    const [p] = closedPeriods(new Date("2026-11-28T15:00:00Z"), 26, 1);
    expect(p.label).toBe("26/10/2026 a 25/11/2026");
    expect(p.period.endsAt.toISOString()).toBe("2026-11-26T03:00:00.000Z");
  });

  it("antes do dia de corte, o período corrente ainda é o do mês anterior", () => {
    const [p] = closedPeriods(new Date("2026-11-10T15:00:00Z"), 26, 1);
    expect(p.label).toBe("26/09/2026 a 25/10/2026");
  });

  it("no instante exato do fim do período, ele já conta como fechado", () => {
    const [p] = closedPeriods(new Date("2026-11-01T03:00:00Z"), 1, 1);
    expect(p.label).toBe("01/10/2026 a 31/10/2026");
  });

  it("virada de ano", () => {
    const [p] = closedPeriods(new Date("2027-01-26T15:00:00Z"), 26, 1);
    expect([p.year, p.month, p.label]).toEqual([2026, 12, "26/12/2026 a 25/01/2027"]);
  });
});

describe("periodsDueForGeneration", () => {
  it("a regra: gera 6 h (BRT) depois que o período fecha", () => {
    expect(INVOICE_GENERATE_AFTER_HOURS).toBe(6);
  });

  it("às 06:00 BRT do dia seguinte ao último dia, o período está pronto", () => {
    const due = periodsDueForGeneration(new Date("2026-11-01T09:00:00Z"), 1);
    expect(due.map((p) => p.label)).toEqual(["01/10/2026 a 31/10/2026"]);
  });

  it("um segundo antes das 06:00 BRT ainda não (os últimos dados podem estar chegando)", () => {
    expect(periodsDueForGeneration(new Date("2026-11-01T08:59:59Z"), 1)).toEqual([]);
  });

  it("período com corte no dia 26: pronto em 26/11 às 06:00", () => {
    expect(periodsDueForGeneration(new Date("2026-11-26T09:00:00Z"), 26).map((p) => p.label)).toEqual(["26/10/2026 a 25/11/2026"]);
  });

  it("não vai ao passado distante: períodos fechados há mais de 10 dias ficam de fora (evita inundar no primeiro uso)", () => {
    expect(INVOICE_LOOKBACK_DAYS).toBe(10);
    expect(periodsDueForGeneration(new Date("2026-11-20T15:00:00Z"), 1)).toEqual([]);
    // 10 dias depois do fim ainda vale; 11, não
    expect(periodsDueForGeneration(new Date("2026-11-11T03:00:00Z"), 1)).toHaveLength(1);
    expect(periodsDueForGeneration(new Date("2026-11-11T03:00:01Z"), 1)).toEqual([]);
  });

  it("no meio do período nada está pronto", () => {
    expect(periodsDueForGeneration(new Date("2026-11-15T15:00:00Z"), 1)).toEqual([]);
  });
});

describe("recentPeriods (corrente + anteriores, para os filtros de XDR)", () => {
  const NOW = new Date("2026-11-28T15:00:00Z");

  it("dia 26: período corrente (26/11–25/12) e os anteriores", () => {
    expect(recentPeriods(NOW, 26, 2).map((p) => p.label)).toEqual(["26/11/2026 a 25/12/2026", "26/10/2026 a 25/11/2026"]);
  });

  it("dia 1: novembro e outubro", () => {
    expect(recentPeriods(NOW, 1, 2).map((p) => p.label)).toEqual(["01/11/2026 a 30/11/2026", "01/10/2026 a 31/10/2026"]);
  });

  it("antes do dia inicial do mês, o corrente é o período que começou no mês anterior", () => {
    expect(recentPeriods(new Date("2026-11-10T15:00:00Z"), 26, 1)[0].label).toBe("26/10/2026 a 25/11/2026");
  });

  it("virada de ano e quantidade maior", () => {
    expect(recentPeriods(new Date("2027-01-10T15:00:00Z"), 26, 2).map((p) => [p.year, p.month])).toEqual([[2026, 12], [2026, 11]]);
    expect(recentPeriods(NOW, 26, 4).map((p) => p.label)).toEqual([
      "26/11/2026 a 25/12/2026",
      "26/10/2026 a 25/11/2026",
      "26/09/2026 a 25/10/2026",
      "26/08/2026 a 25/09/2026",
    ]);
  });
});
