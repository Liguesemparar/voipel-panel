import { requireUser } from "@/lib/auth-server";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { accessLocations, clients } from "@/db/schema";
import { buildReportData } from "@/features/reports/build-report";
import { partialCoverage } from "@/features/reports/coverage";
import { selectablePeriods } from "@/features/reports/generate";
import { formatBRL } from "@/lib/money";
import { periodStartingIn } from "@/lib/time";
import { DownloadButton } from "./download-button";

export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ client?: string; period?: string }> }) {
  await requireUser();
  const { client: clientId, period: periodParam } = await searchParams;
  const db = getDb();
  const all = await db.select().from(clients).where(eq(clients.active, true)).orderBy(asc(clients.name));
  const client = clientId ? all.find((c) => c.id === clientId) : undefined;
  const periods = client ? selectablePeriods(new Date(), client.periodStartDay) : [];
  const m = periodParam ? /^(\d{4})-(\d{2})$/.exec(periodParam) : null;
  const chosen = client && m ? periods.find((p) => p.year === Number(m[1]) && p.month === Number(m[2])) : undefined;
  const preview =
    client && chosen
      ? await buildReportData(db, {
          clientId: client.id,
          period: periodStartingIn(chosen.year, chosen.month, client.periodStartDay),
          balances: new Map(),
        })
      : null;

  const partial =
    client && chosen
      ? partialCoverage(
          periodStartingIn(chosen.year, chosen.month, client.periodStartDay),
          await db
            .select({ name: accessLocations.name, firstSyncedFrom: accessLocations.firstSyncedFrom })
            .from(accessLocations)
            .where(eq(accessLocations.clientId, client.id)),
        )
      : [];

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Relatórios</h1>

      <form className="flex max-w-xl items-end gap-2">
        <label className="grid flex-1 gap-1 text-sm">
          Cliente
          <select name="client" defaultValue={clientId ?? ""} className="h-9 rounded-md border bg-background px-2">
            <option value="" disabled>Selecione…</option>
            {all.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <button type="submit" className={buttonVariants({ variant: "secondary" })}>Escolher</button>
      </form>

      {client && (
        <section className="space-y-2">
          <h2 className="font-medium">Período</h2>
          <div className="flex gap-2">
            {periods.map((p) => {
              const key = `${p.year}-${String(p.month).padStart(2, "0")}`;
              return (
                <Link
                  key={key}
                  href={`/reports?client=${client.id}&period=${key}`}
                  className={buttonVariants({ variant: periodParam === key ? "default" : "outline" })}
                >
                  {p.label}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {preview && client && chosen && (
        <section className="space-y-3">
          <h2 className="font-medium">Prévia dos totais</h2>
          <p className="text-sm text-muted-foreground">
            Valores já sincronizados (podem estar até 1 h atrás). Ao baixar, os dados são atualizados no PortaOne antes de gerar o PDF.
          </p>
          {preview.unclassified.count > 0 && (
            <p role="alert" className="text-sm font-medium text-destructive">
              Há {preview.unclassified.count} lançamento(s) de tipo não reconhecido no período ({formatBRL(preview.unclassified.total)}) que
              não entram no total. Confira no PortaOne antes de enviar o extrato.
            </p>
          )}
          {partial.length > 0 && (
            <p className="text-sm text-amber-600">
              O histórico de {partial.join(", ")} só foi sincronizado a partir de depois do início deste período; a prévia pode estar incompleta.
              Ao baixar, o período inteiro é buscado no PortaOne.
            </p>
          )}
          {preview.locations.length === 0 ? (
            <p className="text-sm text-destructive">Este cliente não tem locais vinculados.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Local</TableHead><TableHead className="text-right">Chamadas</TableHead><TableHead className="text-right">Ajustes</TableHead><TableHead className="text-right">Subtotal</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {preview.locations.map((l) => (
                  <TableRow key={l.iCustomer}>
                    <TableCell>{l.name}</TableCell>
                    <TableCell className="text-right">{formatBRL(l.totals.calls)}</TableCell>
                    <TableCell className="text-right">{formatBRL(l.totals.adjustments)}</TableCell>
                    <TableCell className="text-right">{formatBRL(l.totals.subtotal)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-semibold">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right">{formatBRL(preview.totals.calls)}</TableCell>
                  <TableCell className="text-right">{formatBRL(preview.totals.adjustments)}</TableCell>
                  <TableCell className="text-right">{formatBRL(preview.totals.total)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
          <DownloadButton
            url={`/api/reports/${client.id}/${chosen.year}-${String(chosen.month).padStart(2, "0")}`}
            filename={`Extrato - ${client.name} - ${chosen.year}-${String(chosen.month).padStart(2, "0")}.pdf`}
          />
        </section>
      )}
    </div>
  );
}
