import { asc, desc, eq } from "drizzle-orm";
import { Activity, RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { accessLocations, clients, syncRuns, syncState } from "@/db/schema";
import { requireUser } from "@/lib/auth-server";
import { formatSaoPaulo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { LoadHistoryButton } from "../dashboard/load-history-button";
import { syncNowAction } from "./actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; className: string }> = {
  ok: { label: "ok", className: "bg-emerald-100 text-emerald-800" },
  partial: { label: "parcial", className: "bg-amber-100 text-amber-800" },
  error: { label: "erro", className: "bg-destructive/10 text-destructive" },
  running: { label: "em andamento", className: "bg-accent text-accent-foreground" },
};

const KIND: Record<string, string> = { hourly: "horária", "on-demand": "ao gerar conta", backfill: "carga inicial", invoices: "geração de contas" };

export default async function SyncPage() {
  await requireUser();
  const db = getDb();
  const runs = await db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).limit(20);
  const locs = await db
    .select({ client: clients.name, location: accessLocations.name, iCustomer: accessLocations.iCustomer, syncedTo: syncState.syncedTo })
    .from(accessLocations)
    .innerJoin(clients, eq(clients.id, accessLocations.clientId))
    .leftJoin(syncState, eq(syncState.iCustomer, accessLocations.iCustomer))
    .orderBy(asc(clients.name), asc(accessLocations.sortOrder));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sincronização"
        description="Os dados do PortaOne são atualizados de hora em hora e, de novo, na hora de gerar cada conta. “Carregar histórico” busca o histórico necessário ao dashboard (desde a segunda-feira da semana do dia 1º do mês anterior) para os locais que ainda não têm."
        actions={
          <div className="flex gap-2">
            <LoadHistoryButton size="lg" />
            <form action={syncNowAction}>
              <Button type="submit" size="lg" className="h-9 px-4">
                <RefreshCw /> Sincronizar agora
              </Button>
            </form>
          </div>
        }
      />

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Últimas execuções</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {runs.length === 0 ? (
            <EmptyState icon={Activity} title="Nenhuma execução registrada" description="Clique em “Sincronizar agora” ou aguarde o próximo ciclo horário." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Início</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Lidos</TableHead>
                  <TableHead>Erros</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((r) => {
                  const errors = r.errors as { iCustomer: number; message: string }[];
                  const st = STATUS[r.status] ?? { label: r.status, className: "bg-muted text-muted-foreground" };
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="tabular-nums">{formatSaoPaulo(r.startedAt)}</TableCell>
                      <TableCell className="text-muted-foreground">{KIND[r.kind] ?? r.kind}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={cn("border-0", st.className)}>{st.label}</Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.fetched}</TableCell>
                      <TableCell className="max-w-md truncate text-xs text-muted-foreground" title={errors.map((e) => `#${e.iCustomer}: ${e.message}`).join(" · ")}>
                        {errors.map((e) => `#${e.iCustomer}: ${e.message}`).join(" · ")}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Locais e último ponto sincronizado</CardTitle>
          <CardDescription>Só os customers vinculados a um local são sincronizados.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {locs.length === 0 ? (
            <EmptyState icon={Activity} title="Nenhum local vinculado" description="Vincule customers do PortaOne aos clientes para começar a sincronizar." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Local</TableHead>
                  <TableHead>Sincronizado até</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {locs.map((l) => (
                  <TableRow key={l.iCustomer}>
                    <TableCell className="font-medium">{l.client}</TableCell>
                    <TableCell>{l.location}</TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">{l.syncedTo ? formatSaoPaulo(l.syncedTo) : "ainda não sincronizado"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
