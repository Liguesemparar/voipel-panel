import { describe, expect, it } from "vitest";
import {
  dueDate,
  formatDuration,
  formatSaoPaulo,
  fromApiUtc,
  periodStartingIn,
  previousMonthStart,
  toApiUtc,
} from "@/lib/time";

describe("periodStartingIn", () => {
  it("período 26/10 → 25/11 em BRT", () => {
    const p = periodStartingIn(2026, 10, 26);
    expect(p.startsAt.toISOString()).toBe("2026-10-26T03:00:00.000Z");
    expect(p.endsAt.toISOString()).toBe("2026-11-26T03:00:00.000Z");
    expect(p.lastDay).toBe("2026-11-25");
  });

  it("mês-calendário quando o dia inicial é 1", () => {
    const p = periodStartingIn(2026, 10, 1);
    expect(p.startsAt.toISOString()).toBe("2026-10-01T03:00:00.000Z");
    expect(p.endsAt.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(p.lastDay).toBe("2026-10-31");
  });

  it("vira o ano", () => {
    expect(periodStartingIn(2026, 12, 26).endsAt.toISOString()).toBe("2027-01-26T03:00:00.000Z");
  });
});

describe("dueDate", () => {
  it("último dia do período + offset", () => {
    expect(dueDate(periodStartingIn(2026, 10, 26), 7)).toBe("2026-12-02");
  });
});

describe("formatação de data e hora", () => {
  it("formatSaoPaulo converte UTC para BRT", () => {
    expect(formatSaoPaulo("2026-10-26T08:48:52Z")).toBe("26/10/2026 05:48:52");
  });

  it("toApiUtc / fromApiUtc fazem ida e volta", () => {
    const d = new Date("2026-10-26T08:48:52Z");
    expect(toApiUtc(d)).toBe("2026-10-26 08:48:52");
    expect(fromApiUtc("2026-10-26 08:48:52").toISOString()).toBe(d.toISOString());
  });
});

describe("formatDuration", () => {
  it.each([
    [60, "0:01:00"],
    [840, "0:14:00"],
    [3661, "1:01:01"],
    [0, "0:00:00"],
  ])("%i s → %s", (s, expected) => {
    expect(formatDuration(s)).toBe(expected);
  });
});

describe("previousMonthStart", () => {
  it("00:00 BRT do dia 1º do mês anterior (como instante UTC)", () => {
    expect(previousMonthStart(new Date("2026-11-28T15:00:00Z")).toISOString()).toBe("2026-10-01T03:00:00.000Z");
  });

  it("às 01:00 BRT do dia 1º (ainda 'ontem' em UTC) já conta o mês novo", () => {
    expect(previousMonthStart(new Date("2026-12-01T04:00:00Z")).toISOString()).toBe("2026-11-01T03:00:00.000Z");
  });

  it("virada de ano", () => {
    expect(previousMonthStart(new Date("2027-01-10T15:00:00Z")).toISOString()).toBe("2026-12-01T03:00:00.000Z");
  });
});
