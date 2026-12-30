import { describe, expect, it } from "vitest";
import { accessLocations, clients, poCustomers, xdrs } from "@/db/schema";
import { weeklyComparison } from "@/features/dashboard/weekly";
import { setupTestDb } from "../db/helpers";

const t = setupTestDb();
const SAT_28_NOV = new Date("2026-11-28T15:00:00Z"); // sábado, 12:00 BRT

let seq = 1;
type Kind = "call_out" | "call_in" | "adjustment" | "credit";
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
    { iCustomer: 2, name: "Pre - Sem vínculo" },
  ]);
  const [a] = await t.db.insert(clients).values({ name: "A" }).returning();
  await t.db.insert(accessLocations).values({ clientId: a.id, name: "A1", iCustomer: 1 });
}

describe("weeklyComparison", () => {
  it("agrupa por semana seg–dom, atribuída ao mês pela quinta-feira (o domingo 01/11 conta na semana 5 de outubro)", async () => {
    await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-10-30T15:00:00Z", "10"), // sex 30/10 → out, semana 5
      x(1, "call_out", "2026-11-01T15:00:00Z", "5"), // dom 01/11 → out, semana 5
      x(1, "call_out", "2026-11-02T15:00:00Z", "7"), // seg 02/11 → nov, semana 1
      x(1, "call_out", "2026-10-07T15:00:00Z", "3"), // qua 07/10 → out, semana 2
    ]);
    const r = await weeklyComparison(t.db, SAT_28_NOV);
    const prev = (i: number) => r.weeks.find((w) => w.index === i)!.previous!;
    const cur = (i: number) => r.weeks.find((w) => w.index === i)!.current!;
    expect(prev(5)).toMatchObject({ start: "2026-10-26", end: "2026-11-01", total: "15.000000" });
    expect(prev(2).total).toBe("3.000000");
    expect(cur(1)).toMatchObject({ start: "2026-11-02", end: "2026-11-08", total: "7.000000" });
  });

  it("mês com 5 semanas × mês com 4: a linha 5 tem o mês anterior e o atual nulo", async () => {
    await seed();
    const r = await weeklyComparison(t.db, SAT_28_NOV);
    expect(r.weeks).toHaveLength(5);
    expect(r.weeks[4].previous).not.toBeNull();
    expect(r.weeks[4].current).toBeNull();
    expect(r.weeks.slice(0, 4).every((w) => w.current !== null && w.previous !== null)).toBe(true);
  });

  it("semanas passadas são 'complete'; a que contém hoje é 'in_progress' com os dias já decorridos", async () => {
    await seed();
    const r = await weeklyComparison(t.db, SAT_28_NOV);
    expect(r.weeks.slice(0, 3).map((w) => w.current!.status)).toEqual(["complete", "complete", "complete"]);
    expect(r.weeks[3].current).toMatchObject({ status: "in_progress", daysElapsed: 6, start: "2026-11-23", end: "2026-11-29" });
    expect(r.weeks.every((w) => w.previous === null || w.previous.status === "complete")).toBe(true);
  });

  it("semanas futuras do mês atual não têm ponto (current nulo)", async () => {
    await seed();
    const r = await weeklyComparison(t.db, new Date("2026-11-10T15:00:00Z")); // terça
    expect(r.weeks[0].current!.status).toBe("complete");
    expect(r.weeks[1].current).toMatchObject({ status: "in_progress", daysElapsed: 2 });
    expect(r.weeks[2].current).toBeNull();
    expect(r.weeks[3].current).toBeNull();
  });

  it("na semana em andamento informa o total do mês anterior nos MESMOS dias (seg–qua × seg–qua)", async () => {
    await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-10-05T15:00:00Z", "10"), // seg
      x(1, "call_out", "2026-10-06T15:00:00Z", "20"), // ter
      x(1, "call_out", "2026-10-07T15:00:00Z", "30"), // qua
      x(1, "call_out", "2026-10-08T15:00:00Z", "100"), // qui — fora dos mesmos dias
      x(1, "call_out", "2026-11-09T15:00:00Z", "4"),
      x(1, "call_out", "2026-11-11T15:00:00Z", "6"),
    ]);
    const r = await weeklyComparison(t.db, new Date("2026-11-11T15:00:00Z")); // quarta, 3 dias
    expect(r.weeks[1].current).toMatchObject({ status: "in_progress", daysElapsed: 3, total: "10.000000" });
    expect(r.weeks[1].previous!.total).toBe("160.000000");
    expect(r.weeks[1].previousSameDays).toBe("60.000000");
  });

  it("só conta chamadas efetuadas de locais vinculados, em horário de Brasília", async () => {
    await seed();
    await t.db.insert(xdrs).values([
      x(1, "call_out", "2026-11-02T02:30:00Z", "1"), // dom 01/11 23:30 BRT → outubro semana 5
      x(1, "call_out", "2026-11-02T03:00:00Z", "2"), // seg 02/11 00:00 BRT → novembro semana 1
      x(1, "adjustment", "2026-11-03T15:00:00Z", "58"),
      x(1, "credit", "2026-11-03T15:00:00Z", "-80"),
      x(1, "call_in", "2026-11-03T15:00:00Z", "9"),
      x(2, "call_out", "2026-11-03T15:00:00Z", "999"), // sem vínculo
    ]);
    const r = await weeklyComparison(t.db, SAT_28_NOV);
    expect(r.weeks[4].previous!.total).toBe("1.000000");
    expect(r.weeks[0].current!.total).toBe("2.000000");
  });

  it("virada de ano: dezembro termina em janeiro e o domingo 10/01 já é semana em andamento de janeiro", async () => {
    await seed();
    await t.db.insert(xdrs).values([x(1, "call_out", "2027-01-02T15:00:00Z", "8")]); // sáb 02/01 → dezembro, semana 5
    const r = await weeklyComparison(t.db, new Date("2027-01-10T15:00:00Z")); // domingo
    expect(r.previousLabel).toBe("Dezembro de 2026");
    expect(r.weeks[4].previous).toMatchObject({ start: "2026-12-28", end: "2027-01-03", total: "8.000000" });
    expect(r.weeks[0].current).toMatchObject({ start: "2027-01-04", status: "in_progress", daysElapsed: 7 });
  });

  it("rótulos em português e série zerada quando não há dados", async () => {
    const r = await weeklyComparison(t.db, SAT_28_NOV);
    expect(r.currentLabel).toBe("Novembro de 2026");
    expect(r.previousLabel).toBe("Outubro de 2026");
    expect(r.weeks.every((w) => (w.previous?.total ?? "0.000000") === "0.000000")).toBe(true);
  });
});
