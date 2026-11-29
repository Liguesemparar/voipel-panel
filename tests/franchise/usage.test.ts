import { describe, expect, it } from "vitest";
import { levelFor, parseAmount, toFranchiseUsage, type VdCounter } from "@/features/franchise/usage";

/** Formato real devolvido por `Account/get_full_vd_counter_info` (valores fictícios). */
const voice = (over: Partial<VdCounter> = {}): VdCounter => ({
  i_service: 3,
  service_name: "Voice Calls",
  dg_name: "BRAZIL",
  allocated_amount: 630,
  threshold: "630 minute",
  used: "151.1 minute",
  remaining: "478.9 minute",
  period_from: "2026-11-27 21:12:33",
  period_to: "2026-11-30 23:00:00",
  next_discount_level: "Service Blocked",
  ...over,
});

describe("parseAmount", () => {
  it("lê o número de textos com unidade", () => {
    expect(parseAmount("151.1 minute")).toBe(151.1);
    expect(parseAmount("0 minute")).toBe(0);
    expect(parseAmount("630 minute")).toBe(630);
  });
  it("aceita número puro e rejeita o que não é número", () => {
    expect(parseAmount(630)).toBe(630);
    expect(parseAmount("12.5")).toBe(12.5);
    expect(parseAmount("unlimited")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(parseAmount(null)).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
  });
});

describe("levelFor", () => {
  it("ok abaixo de 80%, atenção a partir de 80%, crítico a partir de 95%, esgotada a partir de 100%", () => {
    expect(levelFor(0)).toBe("ok");
    expect(levelFor(0.799)).toBe("ok");
    expect(levelFor(0.8)).toBe("warning");
    expect(levelFor(0.949)).toBe("warning");
    expect(levelFor(0.95)).toBe("critical");
    expect(levelFor(0.999)).toBe("critical");
    expect(levelFor(1)).toBe("exhausted");
    expect(levelFor(1.4)).toBe("exhausted");
  });
});

describe("toFranchiseUsage", () => {
  it("calcula usado, limite, restante e proporção do contador de voz", () => {
    const u = toFranchiseUsage([voice()])!;
    expect(u).toMatchObject({ used: 151.1, limit: 630, remaining: 478.9, unit: "minute", level: "ok", blocksWhenExhausted: true });
    expect(u.ratio).toBeCloseTo(151.1 / 630, 6);
    expect(u.periodEnd?.toISOString()).toBe("2026-11-30T23:00:00.000Z"); // a API fala em UTC
  });

  it("não acusa bloqueio quando o próximo nível não é 'Service Blocked'", () => {
    expect(toFranchiseUsage([voice({ next_discount_level: "N/A" })])!.blocksWhenExhausted).toBe(false);
    expect(toFranchiseUsage([voice({ next_discount_level: undefined })])!.blocksWhenExhausted).toBe(false);
  });

  it("sem o campo `used`, deduz de limite − restante", () => {
    const u = toFranchiseUsage([voice({ used: undefined, remaining: "478.9 minute" })])!;
    expect(u.used).toBeCloseTo(151.1, 6);
  });

  it("sem `allocated_amount`, usa o limite do texto de `threshold`", () => {
    expect(toFranchiseUsage([voice({ allocated_amount: undefined })])!.limit).toBe(630);
  });

  it("franquia estourada: restante nunca é negativo e o nível é 'esgotada'", () => {
    const u = toFranchiseUsage([voice({ used: "700 minute", remaining: "0 minute" })])!;
    expect(u.remaining).toBe(0);
    expect(u.ratio).toBeGreaterThan(1);
    expect(u.level).toBe("exhausted");
  });

  it("ignora contadores que não são de voz e fica com o mais crítico entre os de voz", () => {
    const data = { i_service: 5, service_name: "Data", used: "999 minute", threshold: "1000 minute", allocated_amount: 1000 };
    const folga = voice({ used: "10 minute", remaining: "620 minute", dg_name: "A" });
    const critico = voice({ used: "600 minute", remaining: "30 minute", dg_name: "B" });
    const u = toFranchiseUsage([data, folga, critico])!;
    expect(u.used).toBe(600);
    expect(u.level).toBe("critical");
  });

  it("devolve null quando não há contador de voz ou o limite é inválido", () => {
    expect(toFranchiseUsage([])).toBeNull();
    expect(toFranchiseUsage([{ i_service: 5, used: "1 minute", allocated_amount: 10 }])).toBeNull();
    expect(toFranchiseUsage([voice({ allocated_amount: 0, threshold: "0 minute" })])).toBeNull();
    expect(toFranchiseUsage([voice({ allocated_amount: undefined, threshold: "unlimited" })])).toBeNull();
  });
});
