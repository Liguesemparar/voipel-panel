/**
 * Conferência ao vivo: sincroniza do PortaOne de verdade para um banco descartável (`voipel_verify`),
 * gera os relatórios e compara com os valores de referência das planilhas manuais de outubro/2026.
 * Uso: npm run verify:live   (sai com código ≠ 0 se algo divergir)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { PDFParse } from "pdf-parse";
import { closeDb, getDb, type Db } from "../src/db/client";
import { accessLocations, clients } from "../src/db/schema";
import { getEnv } from "../src/env";
import { buildInvoiceDocument, generateInvoice } from "../src/features/invoices/service";
import type { InvoiceStorage } from "../src/features/invoices/storage";
import { syncPoCustomers } from "../src/features/sync/customer-sync";
import { createPortaOneClient } from "../src/lib/portaone/client";
import { periodStartingIn } from "../src/lib/time";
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

const CASES_FILE = process.env.VERIFY_CASES ?? "docs/samples/verify-live-cases.json";

/** Os valores de referência vêm das planilhas dos clientes: ficam em arquivo local, fora do git. */
function loadCases(): Case[] {
  try {
    return JSON.parse(readFileSync(path.resolve(process.cwd(), CASES_FILE), "utf8")).cases as Case[];
  } catch {
    console.error(`Casos de referência não encontrados em ${CASES_FILE}. Copie scripts/verify-live.cases.example.json para lá e ajuste.`);
    process.exit(2);
  }
}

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
  await db.execute(sql`truncate access_locations, clients, xdrs, sync_state, sync_runs, invoices restart identity cascade`);
}

async function main() {
  const env = getEnv();
  const db = await freshVerifyDb();
  const po = createPortaOneClient({ baseUrl: env.PORTAONE_BASE_URL, login: env.PORTAONE_LOGIN, token: env.PORTAONE_API_TOKEN });
  console.log(`Customers no espelho: ${await syncPoCustomers({ db, po })}`);

  let failures = 0;
  for (const c of loadCases()) {
    await reset(db);
    const [client] = await db.insert(clients).values({ name: c.name, periodStartDay: c.startDay, dueOffsetDays: 7 }).returning();
    await db.insert(accessLocations).values(c.locs.map((l, i) => ({ clientId: client.id, name: l.name, iCustomer: l.iCustomer, sortOrder: i })));

    const started = Date.now();
    const files = new Map<string, Buffer>();
    const storage: InvoiceStorage = { put: async (k, d) => void files.set(k, d), get: async (k) => files.get(k) ?? null };
    const period = periodStartingIn(c.year, c.month, c.startDay);
    // Dados e PDF montados exatamente como a conta (sincroniza o período inteiro no PortaOne de verdade).
    const { data, pdf } = await buildInvoiceDocument({ db, po, storage }, client, period, c.locs.map((l) => l.iCustomer));
    const problems = compare(c, data);
    if (c.expect.pdfContains) {
      // Caminho completo: gera, arquiva e registra a conta; o arquivo guardado tem que ser o PDF e o snapshot, os totais.
      const inv = await generateInvoice({ db, po, storage }, { clientId: client.id, year: c.year, month: c.month, trigger: "manual", userId: "verify-live" });
      if (!files.has(inv.storageKey)) problems.push("conta gerada, mas o PDF não foi arquivado");
      if (money((inv.totals as { total: string }).total) !== c.expect.total) problems.push(`snapshot da conta: total ${(inv.totals as { total: string }).total}`);
    }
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
  eq("lançamentos de tipo desconhecido (devem ser 0)", d.unclassified.count, 0);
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
