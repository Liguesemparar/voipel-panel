import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { BILLING_LABEL, toBillingType } from "@/features/clients/billing";
import { listClients } from "@/features/clients/service";
import { requireUser } from "@/lib/auth-server";
import { CreateClientDialog } from "./client-dialogs";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  await requireUser();
  const rows = await listClients(getDb());
  return (
    <>
      <PageHeader
        title="Clientes"
        description="Cada cliente reúne seus locais de acesso e define o período e o vencimento da conta."
        actions={<CreateClientDialog />}
      />
      <Card className="gap-0 py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={Users} title="Nenhum cliente cadastrado ainda" description="Crie o primeiro cliente e depois vincule os customers do PortaOne como locais de acesso.">
              <CreateClientDialog variant="outline" />
            </EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead className="text-right">Locais</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => (
                  <TableRow key={c.id} className="group relative">
                    <TableCell>
                      <Link href={`/clients/${c.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">
                        {c.name}
                      </Link>
                      {!c.active && <Badge variant="secondary" className="ml-2">inativo</Badge>}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={c.billingType === "postpaid" ? "border-0 bg-amber-100 text-amber-800" : "border-0 bg-accent text-accent-foreground"}>
                        {BILLING_LABEL[toBillingType(c.billingType)]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">começa no dia {c.periodStartDay}</TableCell>
                    <TableCell className="text-muted-foreground">{toBillingType(c.billingType) === "postpaid" ? `${c.dueOffsetDays} dias após o fim` : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.locationCount}</TableCell>
                    <TableCell className="text-muted-foreground">
                      <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
