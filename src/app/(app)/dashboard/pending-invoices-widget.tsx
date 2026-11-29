import { Mail, MailWarning } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { BILLING_LABEL, toBillingType } from "@/features/clients/billing";
import { listPendingReview, type PendingReviewRow } from "@/features/invoices/delivery";
import { dueLabel, invoicePeriodLabel } from "@/features/invoices/format";
import { formatBRL } from "@/lib/money";
import { formatSaoPaulo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ReviewInvoiceDialog } from "../invoices/review-invoice-dialog";

/** A coluna de ação fica fixa à direita: em telas estreitas a tabela rola, mas o botão "Revisar" nunca sai da vista. */
const STICKY = "sticky right-0";

/** Contas geradas e ainda não enviadas nem ignoradas: ninguém envia sozinho, alguém precisa avaliar. */
export async function PendingInvoicesWidget() {
  return <PendingInvoicesCard rows={await listPendingReview(getDb())} />;
}

/**
 * Destaque no topo da home, com as cores invertidas (fundo `primary`, texto claro). Só existe quando há contas
 * aguardando revisão: sem pendências não renderiza nada. Usa só tokens do tema, então o modo escuro acompanha.
 */
export function PendingInvoicesCard({ rows }: { rows: PendingReviewRow[] }) {
  if (rows.length === 0) return null;

  return (
    <Card className="gap-0 bg-primary py-0 text-primary-foreground shadow-lg shadow-primary/25">
      <CardHeader className="border-b border-primary-foreground/20 py-4">
        <CardTitle className="flex items-center gap-2">
          <Mail className="size-4" aria-hidden /> Contas aguardando revisão
          <Badge className="bg-primary-foreground text-primary tabular-nums">{rows.length}</Badge>
        </CardTitle>
        <CardDescription className="text-primary-foreground/80">
          Contas novas ainda não enviadas. Abra para conferir o PDF e o e-mail e escolha <b>Enviar</b> ou <b>Ignorar envio</b>; nada sai sozinho.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table className="[&_th:not(.sticky)]:bg-primary-foreground/10 [&_th]:text-primary-foreground/80 [&_tr]:border-primary-foreground/20 [&_tr:hover]:bg-primary-foreground/10">
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead>Período</TableHead>
              <TableHead>Vencimento</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>E-mail</TableHead>
              <TableHead>Gerada em</TableHead>
              <TableHead className={cn(STICKY, "bg-[color-mix(in_oklch,var(--primary),var(--primary-foreground)_10%)] text-right")}>Ação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">
                  {r.clientName}
                  <Badge variant="secondary" className="ml-2 border-0 bg-primary-foreground/15 text-primary-foreground">{BILLING_LABEL[toBillingType(r.billingType)]}</Badge>
                  {r.revision > 1 && <Badge variant="secondary" className="ml-1 border-0 bg-primary-foreground/15 text-primary-foreground">v{r.revision}</Badge>}
                </TableCell>
                <TableCell className="tabular-nums">{invoicePeriodLabel(r.periodStart, r.periodEnd)}</TableCell>
                <TableCell className="tabular-nums">{dueLabel(r.dueDate)}</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{formatBRL((r.totals as { total: string }).total)}</TableCell>
                <TableCell className="text-primary-foreground/80">
                  {r.clientEmail ?? (
                    <span className="inline-flex items-center gap-1 text-amber-200 dark:text-amber-900">
                      <MailWarning className="size-4" aria-hidden /> sem e-mail
                    </span>
                  )}
                </TableCell>
                <TableCell className="tabular-nums text-primary-foreground/80">{formatSaoPaulo(r.generatedAt).slice(0, 16)}</TableCell>
                <TableCell className={cn(STICKY, "bg-primary")}>
                  <div className="flex justify-end">
                    <ReviewInvoiceDialog invoiceId={r.id} clientName={r.clientName} periodLabel={invoicePeriodLabel(r.periodStart, r.periodEnd)} status="pending" triggerVariant="secondary" />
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
