import { CalendarClock, Receipt } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { BILLING_LABEL, toBillingType } from "@/features/clients/billing";
import { INVOICE_GENERATE_AFTER_HOURS } from "@/features/invoices/periods";
import { listInvoices, pendingInvoices } from "@/features/invoices/service";
import { requireUser } from "@/lib/auth-server";
import { GenerateInvoiceButton } from "./generate-invoice-button";
import { InvoiceTable } from "./invoice-table";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function InvoicesPage() {
  await requireUser();
  const db = getDb();
  const [rows, pending] = await Promise.all([listInvoices(db, { limit: 100 }), pendingInvoices(db, new Date())]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contas"
        description={`Contas de telefonia mensais, geradas automaticamente ${INVOICE_GENERATE_AFTER_HOURS} h depois que o período de cada cliente fecha e arquivadas aqui e na aba Contas do cliente.`}
      />

      {pending.length > 0 && (
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle>Aguardando geração</CardTitle>
            <CardDescription>Períodos fechados ainda sem conta. Os automáticos saem na próxima execução do cron; os demais podem ser gerados aqui.</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Geração</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((p) => (
                  <TableRow key={`${p.clientId}|${p.label}`}>
                    <TableCell className="font-medium">
                      {p.clientName}
                      <Badge variant="secondary" className="ml-2 border-0 bg-muted text-muted-foreground">{BILLING_LABEL[toBillingType(p.billingType)]}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">{p.label}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <CalendarClock className="size-4" aria-hidden />
                        {p.auto ? "Automática (próxima execução)" : "Manual"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <GenerateInvoiceButton clientId={p.clientId} year={p.year} month={p.month} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Contas geradas</CardTitle>
          <CardDescription>As 100 mais recentes, de todos os clientes. Para ver todas as contas de um cliente, abra o cliente e vá à aba Contas.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={Receipt} title="Nenhuma conta gerada ainda" description="As contas aparecem aqui assim que o primeiro período fecha e o cron as gera." />
          ) : (
            <InvoiceTable rows={rows} showClient />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
