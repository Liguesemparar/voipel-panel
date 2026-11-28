import { requireUser } from "@/lib/auth-server";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { listClients } from "@/features/clients/service";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  await requireUser();
  const rows = await listClients(getDb());
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Clientes</h1>
        <Link href="/clients/new" className={buttonVariants()}>Novo cliente</Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum cliente cadastrado ainda.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead>Período</TableHead>
              <TableHead>Vencimento</TableHead>
              <TableHead>Locais</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <Link href={`/clients/${c.id}`} className="font-medium underline-offset-4 hover:underline">{c.name}</Link>
                  {!c.active && <Badge variant="secondary" className="ml-2">inativo</Badge>}
                </TableCell>
                <TableCell>a partir do dia {c.periodStartDay}</TableCell>
                <TableCell>{c.dueOffsetDays} dias após o fim</TableCell>
                <TableCell>{c.locationCount}</TableCell>
                <TableCell><Link href={`/clients/${c.id}`} className="text-sm underline-offset-4 hover:underline">Abrir</Link></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
