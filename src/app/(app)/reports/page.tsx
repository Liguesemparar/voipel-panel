import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { AlertTriangle, CalendarRange, FileText } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { accessLocations, clients } from "@/db/schema";
import { buildReportData } from "@/features/reports/build-report";
import { partialCoverage } from "@/features/reports/coverage";
import { selectablePeriods } from "@/features/reports/generate";
import { requireUser } from "@/lib/auth-server";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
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
      <PageHeader title="Relatórios" description="Escolha o cliente e o período, confira a prévia e baixe o extrato em PDF." />

      <Card>
        <CardHeader>
          <CardTitle>1. Cliente</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex max-w-xl items-end gap-2">
            <label className="grid flex-1 gap-1.5 text-sm font-medium">
              Cliente
              <select
                name="client"
                defaultValue={clientId ?? ""}
                className="h-9 rounded-lg border border-input bg-background px-2.5 text-sm font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="" disabled>Selecione…</option>
                {all.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <Button type="submit" variant="secondary" size="lg" className="h-9">Escolher</Button>
          </form>
        </CardContent>
      </Card>

      {client && (
        <Card>
          <CardHeader>
            <CardTitle>2. Período</CardTitle>
            <CardDescription>{client.name}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {periods.map((p) => {
              const key = `${p.year}-${String(p.month).padStart(2, "0")}`;
              return (
                <Link
                  key={key}
                  href={`/reports?client=${client.id}&period=${key}`}
                  className={buttonVariants({ variant: periodParam === key ? "default" : "outline", size: "lg" })}
                >
                  <CalendarRange /> {p.label}
                </Link>
              );
            })}
          </CardContent>
        </Card>
      )}

      {preview && client && chosen && (
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle>3. Prévia e download</CardTitle>
            <CardDescription>
              Valores já sincronizados (podem estar até 1 h atrás). Ao baixar, os dados são atualizados no PortaOne antes de gerar o PDF.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-0 pb-5">
            <div className="space-y-2 px-4 empty:hidden">
              {preview.unclassified.count > 0 && (
                <Alert tone="danger">
                  Há {preview.unclassified.count} lançamento(s) de tipo não reconhecido no período ({formatBRL(preview.unclassified.total)}) que
                  não entram no total. Confira no PortaOne antes de enviar o extrato.
                </Alert>
              )}
              {partial.length > 0 && (
                <Alert tone="warn">
                  O histórico de {partial.join(", ")} só foi sincronizado a partir de depois do início deste período; a prévia pode estar
                  incompleta. Ao baixar, o período inteiro é buscado no PortaOne.
                </Alert>
              )}
            </div>
            {preview.locations.length === 0 ? (
              <EmptyState icon={FileText} title="Este cliente não tem locais vinculados" description="Vincule ao menos um customer do PortaOne na página do cliente." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Local</TableHead>
                    <TableHead className="text-right">Chamadas</TableHead>
                    <TableHead className="text-right">Ajustes</TableHead>
                    <TableHead className="text-right">Subtotal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.locations.map((l) => (
                    <TableRow key={l.iCustomer}>
                      <TableCell className="font-medium">{l.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatBRL(l.totals.calls)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatBRL(l.totals.adjustments)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatBRL(l.totals.subtotal)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                    <TableCell>Total</TableCell>
                    <TableCell className="text-right tabular-nums">{formatBRL(preview.totals.calls)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatBRL(preview.totals.adjustments)}</TableCell>
                    <TableCell className="text-right tabular-nums text-primary">{formatBRL(preview.totals.total)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            )}
            <div className="px-4">
              <DownloadButton
                url={`/api/reports/${client.id}/${chosen.year}-${String(chosen.month).padStart(2, "0")}`}
                filename={`Extrato - ${client.name} - ${chosen.year}-${String(chosen.month).padStart(2, "0")}.pdf`}
              />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Alert({ tone, children }: { tone: "warn" | "danger"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex gap-2 rounded-lg px-3 py-2.5 text-sm",
        tone === "danger" ? "bg-destructive/10 text-destructive" : "bg-amber-50 text-amber-800",
      )}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
