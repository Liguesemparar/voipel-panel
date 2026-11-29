import { describe, expect, it } from "vitest";
import { describeUsage } from "@/features/franchise/view";
import { levelFor, type FranchiseUsage } from "@/features/franchise/usage";

const usage = (used: number, limit = 630, over: Partial<FranchiseUsage> = {}): FranchiseUsage => ({
  used,
  limit,
  remaining: Math.max(limit - used, 0),
  ratio: used / limit,
  level: levelFor(used / limit),
  unit: "minute",
  periodEnd: new Date("2026-11-30T23:00:00Z"),
  blocksWhenExhausted: true,
  ...over,
});

describe("describeUsage", () => {
  it("monta os textos do caso 151,1 de 630 minutos", () => {
    const v = describeUsage(usage(151.1));
    expect(v.headline).toBe("151,1 de 630 min");
    expect(v.usedLabel).toBe("151,1"); // número grande do card
    expect(v.limitLabel).toBe("de 630 min"); // complemento menor ao lado
    expect(v.percentLabel).toBe("24%");
    expect(v.barValue).toBeCloseTo(23.98, 1);
    expect(v.remainingLabel).toBe("Restam 478,9 min");
    expect(v.levelLabel).toBe("Dentro do limite");
    expect(v.renewalLabel).toBe("Renova em 30/11 às 20:00"); // 23:00 UTC = 20:00 em Brasília
    expect(v.blockLabel).toBe("O serviço bloqueia ao esgotar");
  });

  it("não arredonda para 100% enquanto ainda sobra franquia", () => {
    expect(describeUsage(usage(626.9)).percentLabel).toBe("99%");
    expect(describeUsage(usage(630)).percentLabel).toBe("100%");
  });

  it("rotula cada nível", () => {
    expect(describeUsage(usage(520)).levelLabel).toBe("Perto do limite");
    expect(describeUsage(usage(610)).levelLabel).toBe("Quase no limite");
    expect(describeUsage(usage(630)).levelLabel).toBe("Franquia esgotada");
  });

  it("franquia esgotada e estourada", () => {
    const esgotada = describeUsage(usage(630));
    expect(esgotada.remainingLabel).toBe("Sem minutos restantes");
    const estourada = describeUsage(usage(700));
    expect(estourada.percentLabel).toBe("111%");
    expect(estourada.barValue).toBe(100); // a barra nunca passa de 100
    expect(estourada.remainingLabel).toBe("Excedeu em 70 min");
  });

  it("omite renovação e bloqueio quando não se aplicam", () => {
    const v = describeUsage(usage(10, 630, { periodEnd: null, blocksWhenExhausted: false }));
    expect(v.renewalLabel).toBeNull();
    expect(v.blockLabel).toBeNull();
  });

  it("mantém a unidade original quando não é minuto", () => {
    expect(describeUsage(usage(1.5, 10, { unit: "GB" })).headline).toBe("1,5 de 10 GB");
  });
});
