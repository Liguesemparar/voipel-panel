import { describe, expect, it } from "vitest";
import { formatBRL, sumMoney } from "@/lib/money";

describe("sumMoney", () => {
  it("soma com 6 casas sem erro de ponto flutuante", () => {
    expect(sumMoney(["0.07", "0.29", "1.7334"])).toBe("2.093400");
  });
  it("lista vazia dá zero", () => {
    expect(sumMoney([])).toBe("0.000000");
  });
});

describe("formatBRL", () => {
  it.each([
    ["1.7334", "R$ 1,73"],
    ["59.7334", "R$ 59,73"],
    ["0.125", "R$ 0,13"],
    ["-84", "-R$ 84,00"],
    ["1234.5", "R$ 1.234,50"],
  ])("%s → %s", (v, expected) => {
    expect(formatBRL(v)).toBe(expected);
  });
});

import { negateMoney } from "@/lib/money";

describe("negateMoney", () => {
  it("inverte o sinal mantendo 6 casas", () => {
    expect(negateMoney("-64.56")).toBe("64.560000");
    expect(negateMoney("12.5")).toBe("-12.500000");
  });
});
