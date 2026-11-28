/**
 * Conferência ao vivo: sincroniza do PortaOne de verdade para um banco descartável (`voipel_verify`),
 * gera os relatórios e compara com os valores de referência das planilhas manuais de outubro/2026.
 * Uso: npm run verify:live   (sai com código ≠ 0 se algo divergir)
 */
import path from "node:path";
import { Client } from "pg";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { PDFParse } from "pdf-parse";
import { closeDb, getDb, type Db } from "../src/db/client";
import { accessLocations, clients } from "../src/db/schema";
import { getEnv } from "../src/env";
import { generateReport } from "../src/features/reports/generate";
import { syncPoCustomers } from "../src/features/sync/customer-sync";
import { createPortaOneClient } from "../src/lib/portaone/client";
import type { ReportData } from "../src/features/reports/types";

type Loc = { iCustomer: number; name: string; calls?: string };
type Case = {
  name: string;
  startDay: number;
  year: number;
  month: number;
  locs: Loc[];
  expect: { outgoing?: number; incoming?: number; calls: string; adjustments: string; total: string; pdfContains?: string };
};

const REDE: Loc[] = [
  { iCustomer: 15192, name: "Riviera", calls: "60.51" },
  { iCustomer: 15194, name: "Balneário", calls: "0.00" },
  { iCustomer: 15200, name: "Cais", calls: "0.07" },
  { iCustomer: 15172, name: "Centro", calls: "69.61" },
  { iCustomer: 15202, name: "Loja 02", calls: "0.00" },
  { iCustomer: 15189, name: "Loja 01", calls: "35.92" },
  { iCustomer: 19881, name: "Loja 05", calls: "34.51" },
  { iCustomer: 20200, name: "Loja 07", calls: "46.02" },
  { iCustomer: 20113, name: "Loja 06", calls: "21.06" },
  { iCustomer: 20206, name: "Loja 08", calls: "246.98" },
  { iCustomer: 19836, name: "Loja 03", calls: "35.36" },
  { iCustomer: 19837, name: "Loja 04", calls: "12.53" },
  { iCustomer: 20330, name: "Loja 09", calls: "15.43" },
  { iCustomer: 20533, name: "Itaguaí", calls: "0.00" },
  { iCustomer: 83774, name: "Itaguaí 1", calls: "0.00" },
  { iCustomer: 81068, name: "Loja 10", calls: "0.29" },
];

const single = (name: string, iCustomer: number, expect: Case["expect"]): Case => ({
  name, startDay: 1, year: 2026, month: 10, locs: [{ iCustomer, name }], expect,
});

const CASES: Case[] = [
  { name: "Riviera (26/10–25/11)", startDay: 26, year: 2026, month: 10, locs: [REDE[0]], expect: { outgoing: 452, calls: "60.51", adjustments: "0.00", total: "60.51" } },
  { name: "REDE MODELO — 16 locais (26/10–25/11)", startDay: 26, year: 2026, month: 10, locs: REDE, expect: { calls: "578.29", adjustments: "0.00", total: "578.29" } },
  single("Casa das Chaves (out/2026)", 28518, { outgoing: 30, incoming: 1347, calls: "9.50", adjustments: "58.00", total: "67.50", pdfContains: "R$ 67,50" }),
  single("Grupo Zeta (out/2026)", 15198, { outgoing: 910, calls: "871.48", adjustments: "126.00", total: "997.48" }),
  single("Grupo Theta (out/2026)", 28532, { outgoing: 522, calls: "559.00", adjustments: "105.00", total: "664.00" }),
  single("Hotel Beta (out/2026)", 29013, { outgoing: 241, calls: "152.52", adjustments: "150.00", total: "302.52" }),
  single("Clube Gama (out/2026)", 15174, { outgoing: 70, calls: "30.80", adjustments: "29.00", total: "59.80" }),
  single("Transportadora Alfa (out/2026)", 15195, { outgoing: 58, calls: "11.78", adjustments: "87.00", total: "98.78" }),
  single("Advocacia Delta (out/2026)", 27024, { outgoing: 13, calls: "16.80", adjustments: "58.00", total: "74.80" }),
  single("Grupo Eta RJ (out/2026)", 15167, { outgoing: 60, calls: "13.82", adjustments: "58.00", total: "71.82" }),
  single("Grupo Eta SP (out/2026)", 15193, { outgoing: 52, calls: "15.70", adjustments: "29.00", total: "44.70" }),
];

const money = (v: string) => Number(v).toFixed(2);

async function freshVerifyDb(): Promise<Db> {
  const admin = new Client({ connectionString: process.env.DATABASE_URL });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = 'voipel_verify'");
  if (exists.rowCount === 0) await admin.query("create database voipel_verify");
  await admin.end();
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = "/voipel_verify";
  const db = getDb(url.toString());
  await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "src/db/migrations") });
  return db;
}

async function reset(db: Db) {
  await db.execute(sql`truncate access_locations, clients, xdrs, sync_state, sync_runs, reports restart identity cascade`);
}

async function main() {
  const env = getEnv();
  const db = await freshVerifyDb();
  const po = createPortaOneClient({ baseUrl: env.PORTAONE_BASE_URL, login: env.PORTAONE_LOGIN, token: env.PORTAONE_API_TOKEN });
  console.log(`Customers no espelho: ${await syncPoCustomers({ db, po })}`);

  let failures = 0;
  for (const c of CASES) {
    await reset(db);
    const [client] = await db.insert(clients).values({ name: c.name, periodStartDay: c.startDay, dueOffsetDays: 7 }).returning();
    await db.insert(accessLocations).values(c.locs.map((l, i) => ({ clientId: client.id, name: l.name, iCustomer: l.iCustomer, sortOrder: i })));

    const started = Date.now();
    const { data, pdf } = await generateReport({ db, po }, { clientId: client.id, year: c.year, month: c.month, userId: "verify-live" });
    const problems = compare(c, data);
    if (c.expect.pdfContains) {
      const parser = new PDFParse({ data: new Uint8Array(pdf) });
      const text = (await parser.getText()).text;
      await parser.destroy();
      if (!text.includes(c.expect.pdfContains)) problems.push(`PDF não contém "${c.expect.pdfContains}"`);
    }
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (problems.length) {
      failures += 1;
      console.log(`✗ ${c.name} (${secs}s)\n    ${problems.join("\n    ")}`);
    } else {
      console.log(`✓ ${c.name} (${secs}s): chamadas R$ ${money(data.totals.calls)} · ajustes R$ ${money(data.totals.adjustments)} · total R$ ${money(data.totals.total)}`);
    }
  }
  await closeDb();
  console.log(failures ? `\n${failures} divergência(s).` : "\nTudo conferido com as planilhas de referência.");
  process.exit(failures ? 1 : 0);
}

function compare(c: Case, d: ReportData): string[] {
  const out: string[] = [];
  const eq = (label: string, got: string | number, want: string | number) => {
    if (String(got) !== String(want)) out.push(`${label}: obtido ${got}, esperado ${want}`);
  };
  const outgoing = d.locations.reduce((n, l) => n + l.outgoing.length, 0);
  const incoming = d.locations.reduce((n, l) => n + l.incoming.length, 0);
  if (c.expect.outgoing !== undefined) eq("chamadas efetuadas (qtd)", outgoing, c.expect.outgoing);
  if (c.expect.incoming !== undefined) eq("chamadas recebidas (qtd)", incoming, c.expect.incoming);
  eq("total de chamadas", money(d.totals.calls), c.expect.calls);
  eq("total de ajustes", money(d.totals.adjustments), c.expect.adjustments);
  eq("total geral", money(d.totals.total), c.expect.total);
  for (const l of c.locs) {
    if (l.calls === undefined) continue;
    const got = d.locations.find((x) => x.iCustomer === l.iCustomer);
    eq(`local ${l.name}`, got ? money(got.totals.calls) : "ausente", l.calls);
  }
  return out;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
