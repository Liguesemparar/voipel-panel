import { Mail, MailWarning } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { BILLING_LABEL, toBillingType } from "@/features/clients/billing";
import { listPendingReview } from "@/features/invoices/delivery";
import { dueLabel, invoicePeriodLabel } from "@/features/invoices/format";
import { formatBRL } from "@/lib/money";
import { formatSaoPaulo } from "@/lib/time";
import { ReviewInvoiceDialog } from "../invoices/review-invoice-dialog";

/** Contas geradas e ainda não enviadas nem ignoradas: ninguém envia sozinho, alguém precisa avaliar. */
export async function PendingInvoicesWidget() {
  const rows = await listPendingReview(getDb());
  if (rows.length === 0) return null;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="flex items-center gap-2">
          <Mail className="size-4 text-primary" aria-hidden /> Contas aguardando revisão
          <Badge className="tabular-nums">{rows.length}</Badge>
        </CardTitle>
        <CardDescription>
          Contas novas ainda não enviadas. Abra para conferir o PDF e o e-mail e escolha <b>Enviar</b> ou <b>Ignorar envio</b>; nada sai sozinho.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead>Período</TableHead>
              <TableHead>Vencimento</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>E-mail</TableHead>
              <TableHead>Gerada em</TableHead>
              <TableHead className="text-right">Ação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">
                  {r.clientName}
                  <Badge variant="secondary" className="ml-2 border-0 bg-muted text-muted-foreground">{BILLING_LABEL[toBillingType(r.billingType)]}</Badge>
                  {r.revision > 1 && <Badge variant="secondary" className="ml-1 border-0 bg-accent text-accent-foreground">v{r.revision}</Badge>}
                </TableCell>
                <TableCell className="tabular-nums">{invoicePeriodLabel(r.periodStart, r.periodEnd)}</TableCell>
                <TableCell className="tabular-nums">{dueLabel(r.dueDate)}</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{formatBRL((r.totals as { total: string }).total)}</TableCell>
                <TableCell className="text-muted-foreground">
                  {r.clientEmail ?? (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <MailWarning className="size-4" aria-hidden /> sem e-mail
                    </span>
                  )}
                </TableCell>
                <TableCell className="tabular-nums text-muted-foreground">{formatSaoPaulo(r.generatedAt).slice(0, 16)}</TableCell>
                <TableCell>
                  <div className="flex justify-end">
                    <ReviewInvoiceDialog invoiceId={r.id} clientName={r.clientName} periodLabel={invoicePeriodLabel(r.periodStart, r.periodEnd)} status="pending" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
