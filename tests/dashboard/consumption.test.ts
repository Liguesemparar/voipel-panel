import { describe, expect, it } from "vitest";
import { accessLocations, clients, poCustomers, xdrs } from "@/db/schema";
import { dailyConsumption } from "@/features/dashboard/consumption";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
// 28/11/2026 12:00 BRT
const NOW = new Date("2026-11-28T15:00:00Z");

let seq = 1;
type Kind = "call_out" | "call_in" | "call_internal" | "adjustment" | "credit";
const x = (iCustomer: number, kind: Kind, at: string, amount: string) => ({
  iXdr: seq++,
  iCustomer,
  kind,
  connectTime: new Date(at),
  chargedAmount: amount,
  raw: {},
});

async function seed() {
  await t.db.insert(poCustomers).values([
    { iCustomer: 1, name: "Pre - A" },
    { iCustomer: 2, name: "Pre - B" },
    { iCustomer: 3, name: "Pre - Sem vínculo" },
  ]);
  const [a, b] = await t.db.insert(clients).values([{ name: "A" }, { name: "B" }]).returning();
  await t.db.insert(accessLocations).values([
    { clientId: a.id, name: "A1", iCustomer: 1 },
    { clientId: b.id, name: "B1", iCustomer: 2 },
  ]);
}

const amountOf = (points: { day: number; amount: string }[], day: number) => points.find((p) => p.day === day)?.amount;

describe("dailyConsumption", () => {
  it("soma por dia as chamadas efetuadas de todos os clientes (só locais vinculados)", async () => {
    await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-11-10T15:00:00Z", "1.50"),
      x(2, "call_out", "2026-11-10T18:00:00Z", "2.25"),
      x(1, "call_out", "2026-11-11T15:00:00Z", "4"),
      x(3, "call_out", "2026-11-10T15:00:00Z", "999"), // customer sem vínculo
    ]);
    const r = await dailyConsumption(t.db, NOW);
    expect(amountOf(r.current.points, 10)).toBe("3.750000");
    expect(amountOf(r.current.points, 11)).toBe("4.000000");
    expect(r.current.total).toBe("7.750000");
  });

  it("só conta chamadas efetuadas: ajustes, créditos, recebidas e internas ficam fora", async () => {
    await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-11-03T15:00:00Z", "1"),
      x(1, "adjustment", "2026-11-03T15:00:00Z", "58"),
      x(1, "credit", "2026-11-03T15:00:00Z", "-80"),
      x(1, "call_in", "2026-11-03T15:00:00Z", "5"),
      x(1, "call_internal", "2026-11-03T15:00:00Z", "7"),
    ]);
    const r = await dailyConsumption(t.db, NOW);
    expect(r.current.total).toBe("1.000000");
  });

  it("agrupa o dia em horário de Brasília (02:30Z ainda é o dia anterior; 03:00Z já é o dia seguinte)", async () => {
    await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-11-02T02:30:00Z", "1"), // 01/11 23:30 BRT
      x(1, "call_out", "2026-11-02T03:00:00Z", "2"), // 02/11 00:00 BRT
      x(1, "call_out", "2026-11-01T02:59:59Z", "10"), // 31/10 23:59:59 BRT → mês anterior
    ]);
    const r = await dailyConsumption(t.db, NOW);
    expect(amountOf(r.current.points, 1)).toBe("1.000000");
    expect(amountOf(r.current.points, 2)).toBe("2.000000");
    expect(amountOf(r.previous.points, 31)).toBe("10.000000");
  });

  it("o mês atual vai do dia 1 até hoje; o anterior vem completo; dias sem consumo valem 0", async () => {
    await seed();
    await t.db.insert(xdrs).values([x(1, "call_out", "2026-10-15T15:00:00Z", "3")]);
    const r = await dailyConsumption(t.db, NOW);
    expect(r.current.points).toHaveLength(28);
    expect(r.current.points.at(0)!.day).toBe(1);
    expect(r.current.points.at(-1)!.day).toBe(28);
    expect(r.previous.points).toHaveLength(31); // outubro
    expect(amountOf(r.previous.points, 15)).toBe("3.000000");
    expect(amountOf(r.previous.points, 16)).toBe("0.000000");
    expect(r.throughDay).toBe(28);
  });

  it("rótulos dos meses em português", async () => {
    const r = await dailyConsumption(t.db, NOW);
    expect(r.current.label).toBe("novembro de 2026");
    expect(r.previous.label).toBe("outubro de 2026");
  });

  it("compara com o mesmo período do mês anterior e calcula a variação", async () => {
    await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-11-05T15:00:00Z", "15"),
      x(1, "call_out", "2026-10-05T15:00:00Z", "10"), // dentro de 1..28
      x(1, "call_out", "2026-10-30T15:00:00Z", "100"), // depois do dia 28: fora da comparação
    ]);
    const r = await dailyConsumption(t.db, NOW);
    expect(r.previous.total).toBe("110.000000");
    expect(r.previous.samePeriodTotal).toBe("10.000000");
    expect(r.businessDays.variationPct).toBeCloseTo(50, 5); // 20 dias úteis em cada período: média 0,75 × 0,50
  });

  it("sem consumo no período anterior a variação é null (sem divisão por zero)", async () => {
    await seed();
    await t.db.insert(xdrs).values([x(1, "call_out", "2026-11-05T15:00:00Z", "15")]);
    expect((await dailyConsumption(t.db, NOW)).businessDays.variationPct).toBeNull();
  });

  it("queda no consumo dá variação negativa", async () => {
    await seed();
    await t.db.insert(xdrs).values([x(1, "call_out", "2026-11-05T15:00:00Z", "5"), x(1, "call_out", "2026-10-05T15:00:00Z", "20")]);
    expect((await dailyConsumption(t.db, NOW)).businessDays.variationPct).toBeCloseTo(-75, 5);
  });

  it("respeita o tamanho dos meses (31/03 → fevereiro com 28 dias)", async () => {
    await seed();
    const r = await dailyConsumption(t.db, new Date("2027-03-31T15:00:00Z"));
    expect(r.current.points).toHaveLength(31);
    expect(r.previous.points).toHaveLength(28);
    expect(r.previous.label).toBe("fevereiro de 2027");
  });

  it("virada de ano: em janeiro o mês anterior é dezembro do ano passado", async () => {
    const r = await dailyConsumption(t.db, new Date("2027-01-10T15:00:00Z"));
    expect(r.previous.label).toBe("dezembro de 2026");
    expect(r.current.points).toHaveLength(10);
  });

  it("sem nenhum dado devolve séries zeradas", async () => {
    const r = await dailyConsumption(t.db, NOW);
    expect(r.current.total).toBe("0.000000");
    expect(r.previous.total).toBe("0.000000");
    expect(r.current.points.every((p) => p.amount === "0.000000")).toBe(true);
  });

  describe("média por dia útil (seg–sex)", () => {
    it("fim de semana não entra na média nem nos dias contados", async () => {
      await seed();
      await t.db.insert(xdrs).values([
        x(1, "call_out", "2026-11-05T15:00:00Z", "20"), // qui 05/11
        x(1, "call_out", "2026-11-07T15:00:00Z", "1000"), // sáb 07/11 — ignorado na média
        x(1, "call_out", "2026-11-08T15:00:00Z", "1000"), // dom 08/11 — ignorado na média
      ]);
      const r = await dailyConsumption(t.db, NOW);
      expect(r.businessDays.current.days).toBe(20);
      expect(r.businessDays.current.total).toBe("20.000000");
      expect(r.businessDays.current.average).toBe("1.000000");
    });

    it("normaliza meses com quantidades diferentes de dias úteis (totais diferentes, média igual → variação 0)", async () => {
      await seed();
      // 10/12/2026 (quinta): dezembro 1–10 tem 8 dias úteis; novembro 1–10 tem 7.
      await t.db.insert(xdrs).values([
        x(1, "call_out", "2026-12-02T15:00:00Z", "80"), // ter 02/12 (útil) → média 80/8 = 10
        x(1, "call_out", "2026-11-03T15:00:00Z", "70"), // ter 03/11 (útil) → média 70/7 = 10
      ]);
      const r = await dailyConsumption(t.db, new Date("2026-12-10T15:00:00Z"));
      expect(r.businessDays.current).toMatchObject({ days: 8, average: "10.000000" });
      expect(r.businessDays.previous).toMatchObject({ days: 7, average: "10.000000" });
      expect(r.businessDays.variationPct).toBeCloseTo(0, 5);
      expect(Number(r.current.total) / Number(r.previous.samePeriodTotal)).toBeGreaterThan(1.1); // por total pareceria +14%
    });
  });

  describe("média móvel de 7 dias", () => {
    it("cada ponto do mês atual traz a média dos 7 dias terminados nele, inclusive dias do mês anterior", async () => {
      await seed();
      await t.db.insert(xdrs).values([
        ...[28, 29, 30, 31].map((d) => x(1, "call_out", `2026-10-${d}T15:00:00Z`, "7")),
        ...[1, 2, 3].map((d) => x(1, "call_out", `2026-11-0${d}T15:00:00Z`, "14")),
      ]);
      const r = await dailyConsumption(t.db, new Date("2026-11-10T15:00:00Z"));
      const avg = (day: number) => r.current.points.find((p) => p.day === day)!.avg7;
      expect(avg(3)).toBe("10.000000"); // (7×4 + 14×3) / 7 — cruza a virada de mês
      expect(avg(1)).toBe("6.000000"); // 26/10..01/11: (7×4 + 14) / 7
      expect(avg(10)).toBe("0.000000"); // 04–10/11 sem consumo
    });

    it("quem não tem consumo algum fica com média 0", async () => {
      const r = await dailyConsumption(t.db, NOW);
      expect(r.current.points.every((p) => p.avg7 === "0.000000")).toBe(true);
    });
  });
});
