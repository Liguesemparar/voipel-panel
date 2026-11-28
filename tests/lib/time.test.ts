import { describe, expect, it } from "vitest";
import {
  dueDate,
  formatDuration,
  formatSaoPaulo,
  fromApiUtc,
  historyStart,
  monthWeeks,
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

describe("monthWeeks (semana seg–dom pertence ao mês da sua quinta-feira)", () => {
  it("outubro/2026: 5 semanas completas, a primeira começando em 28/09", () => {
    const w = monthWeeks(2026, 10);
    expect(w.map((x) => x.start)).toEqual(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
    expect(w.at(0)!.end).toBe("2026-10-04");
    expect(w.at(-1)!.end).toBe("2026-11-01");
    expect(w.map((x) => x.index)).toEqual([1, 2, 3, 4, 5]);
  });

  it("novembro/2026: 4 semanas; o domingo 01/11 pertence a outubro", () => {
    const w = monthWeeks(2026, 11);
    expect(w.map((x) => x.start)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
    expect(w.at(-1)!.end).toBe("2026-11-29");
  });

  it("dezembro/2026 termina em janeiro (quinta 31/12 → semana até 03/01)", () => {
    const w = monthWeeks(2026, 12);
    expect(w).toHaveLength(5);
    expect(w[0].start).toBe("2026-11-30");
    expect(w.at(-1)).toMatchObject({ start: "2026-12-28", end: "2027-01-03" });
  });

  it("janeiro/2027 e fevereiro/2027 têm 4 semanas", () => {
    expect(monthWeeks(2027, 1).map((x) => x.start)).toEqual(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]);
    expect(monthWeeks(2027, 2)).toHaveLength(4);
  });

  it("todas as semanas têm exatamente 7 dias, de segunda a domingo", () => {
    for (const m of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      for (const w of monthWeeks(2026, m)) {
        const a = new Date(`${w.start}T00:00:00Z`);
        expect(a.getUTCDay()).toBe(1);
        expect((new Date(`${w.end}T00:00:00Z`).getTime() - a.getTime()) / 86_400_000).toBe(6);
      }
    }
  });
});

describe("historyStart", () => {
  it("segunda-feira (00:00 BRT) da semana que contém o dia 1º do mês anterior", () => {
    expect(historyStart(new Date("2026-11-28T15:00:00Z")).toISOString()).toBe("2026-09-28T03:00:00.000Z"); // 01/10 é quinta
  });

  it("se o dia 1º já é segunda-feira, começa nele", () => {
    expect(historyStart(new Date("2026-07-10T15:00:00Z")).toISOString()).toBe("2026-06-01T03:00:00.000Z"); // 01/06/2026 é segunda
  });

  it("se o dia 1º cai numa sexta, volta até a segunda anterior", () => {
    expect(historyStart(new Date("2026-06-15T15:00:00Z")).toISOString()).toBe("2026-04-27T03:00:00.000Z"); // 01/05/2026 é sexta
  });

  it("virada de ano", () => {
    expect(historyStart(new Date("2027-01-10T15:00:00Z")).toISOString()).toBe("2026-11-30T03:00:00.000Z"); // 01/12/2026 é terça
  });
});
