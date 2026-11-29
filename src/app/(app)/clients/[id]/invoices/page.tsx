import { notFound } from "next/navigation";
import { CalendarClock, Receipt } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { getClientWithLocations } from "@/features/clients/service";
import { INVOICE_GENERATE_AFTER_HOURS } from "@/features/invoices/periods";
import { listClientInvoices, missingInvoices } from "@/features/invoices/service";
import { requireUser } from "@/lib/auth-server";
import { ClientHeader, MissingEmailNote } from "../../client-header";
import { ClientTabs } from "../../client-tabs";
import { GenerateInvoiceButton } from "../../../invoices/generate-invoice-button";
import { InvoiceTable } from "../../../invoices/invoice-table";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // gerar uma conta sincroniza o período inteiro no PortaOne

export default async function ClientInvoicesPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const db = getDb();
  const client = await getClientWithLocations(db, id);
  if (!client) notFound();
  const [rows, missing] = await Promise.all([listClientInvoices(db, id), missingInvoices(db, id, new Date(), 3)]);

  return (
    <div className="space-y-6">
      <ClientHeader client={client} locationCount={client.locations.length} />
      <ClientTabs clientId={client.id} active="invoices" />
      {!client.email && <MissingEmailNote />}

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Contas geradas</CardTitle>
          <CardDescription>
            Cada conta é um PDF arquivado do período fechado. Se algo mudar depois (por exemplo, um ajuste lançado no PortaOne), “Regerar” cria uma nova
            versão e a anterior continua guardada.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState icon={Receipt} title="Nenhuma conta gerada ainda" description="As contas são geradas automaticamente quando o período fecha. Você também pode gerar as dos períodos abaixo." />
          ) : (
            <InvoiceTable rows={rows} clientName={client.name} />
          )}
        </CardContent>
      </Card>

      {missing.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Períodos sem conta</CardTitle>
            <CardDescription>
              A conta de cada período é gerada automaticamente {INVOICE_GENERATE_AFTER_HOURS} h depois que ele fecha. Os períodos mais antigos, ou que falharam, podem ser gerados aqui.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {missing.map((m) => (
                <li key={m.label} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <span className="flex items-center gap-2">
                    <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
                    <span className="tabular-nums">{m.label}</span>
                  </span>
                  <GenerateInvoiceButton clientId={client.id} year={m.year} month={m.month} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
