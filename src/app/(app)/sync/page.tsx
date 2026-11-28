import { requireUser } from "@/lib/auth-server";
import { asc, desc, eq } from "drizzle-orm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { accessLocations, clients, syncRuns, syncState } from "@/db/schema";
import { formatSaoPaulo } from "@/lib/time";
import { syncNowAction } from "./actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { ok: "ok", partial: "parcial", error: "erro", running: "em andamento" };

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
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Sincronização</h1>
        <form action={syncNowAction}><Button type="submit">Sincronizar agora</Button></form>
      </div>

      <section className="space-y-2">
        <h2 className="font-medium">Últimas execuções</h2>
        {runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma execução registrada.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Início</TableHead><TableHead>Tipo</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Lidos</TableHead><TableHead>Erros</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r) => {
                const errors = r.errors as { iCustomer: number; message: string }[];
                return (
                  <TableRow key={r.id}>
                    <TableCell>{formatSaoPaulo(r.startedAt)}</TableCell>
                    <TableCell>{r.kind}</TableCell>
                    <TableCell><Badge variant={r.status === "ok" ? "secondary" : r.status === "running" ? "outline" : "destructive"}>{STATUS[r.status] ?? r.status}</Badge></TableCell>
                    <TableCell className="text-right">{r.fetched}</TableCell>
                    <TableCell className="max-w-md text-xs text-muted-foreground">{errors.map((e) => `#${e.iCustomer}: ${e.message}`).join(" · ")}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Locais e último ponto sincronizado</h2>
        <Table>
          <TableHeader>
            <TableRow><TableHead>Cliente</TableHead><TableHead>Local</TableHead><TableHead>Sincronizado até</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {locs.map((l) => (
              <TableRow key={l.iCustomer}>
                <TableCell>{l.client}</TableCell>
                <TableCell>{l.location}</TableCell>
                <TableCell>{l.syncedTo ? formatSaoPaulo(l.syncedTo) : "ainda não sincronizado"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
