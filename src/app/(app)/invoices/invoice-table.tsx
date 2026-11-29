import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dueLabel, invoicePeriodLabel } from "@/features/invoices/format";
import type { Invoice } from "@/features/invoices/service";
import { formatBRL } from "@/lib/money";
import { formatSaoPaulo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { GenerateInvoiceButton } from "./generate-invoice-button";

type Row = Invoice & { clientName?: string };

/** Tabela de contas. A coluna de cliente só aparece na lista geral; "Regerar" só na versão mais recente de cada período. */
export function InvoiceTable({ rows, showClient = false }: { rows: Row[]; showClient?: boolean }) {
  const seen = new Set<string>();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {showClient && <TableHead>Cliente</TableHead>}
          <TableHead>Período</TableHead>
          <TableHead>Vencimento</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead>Versão</TableHead>
          <TableHead>Origem</TableHead>
          <TableHead>Gerada em</TableHead>
          <TableHead className="text-right">Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((inv) => {
          const key = `${inv.clientId}|${inv.periodStart.getTime()}`;
          const latest = !seen.has(key);
          seen.add(key);
          return (
            <TableRow key={inv.id} className={cn(!latest && "text-muted-foreground")}>
              {showClient && <TableCell className="font-medium">{inv.clientName}</TableCell>}
              <TableCell className="tabular-nums">{invoicePeriodLabel(inv.periodStart, inv.periodEnd)}</TableCell>
              <TableCell className="tabular-nums">{dueLabel(inv.dueDate)}</TableCell>
              <TableCell className="text-right tabular-nums font-medium">{formatBRL((inv.totals as { total: string }).total)}</TableCell>
              <TableCell>
                <Badge variant="secondary" className={cn("border-0", latest ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground")}>
                  v{inv.revision}
                  {!latest && " (anterior)"}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">{inv.trigger === "cron" ? "Automática" : "Manual"}</TableCell>
              <TableCell className="tabular-nums text-muted-foreground">{formatSaoPaulo(inv.generatedAt).slice(0, 16)}</TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  <a href={`/api/invoices/${inv.id}/pdf`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <Download /> Baixar
                  </a>
                  {latest && <PeriodRegen clientId={inv.clientId} periodStart={inv.periodStart} />}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** Mês de início do período no calendário de Brasília (para o botão de regerar). */
function PeriodRegen({ clientId, periodStart }: { clientId: string; periodStart: Date }) {
  // o período começa 00:00 BRT (03:00 UTC) no dia `startDay`; somar 12 h cai no mesmo dia em BRT e em UTC
  const d = new Date(periodStart.getTime() + 12 * 3_600_000);
  return <GenerateInvoiceButton clientId={clientId} year={d.getUTCFullYear()} month={d.getUTCMonth() + 1} regenerate />;
}
