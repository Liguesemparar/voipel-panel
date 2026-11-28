import { AlertTriangle, ChevronRight, Wallet } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { BILLING_LABEL } from "@/features/clients/billing";
import { clientBalances, type ClientBalance } from "@/features/dashboard/balances";
import { formatBRL } from "@/lib/money";
import { formatSaoPaulo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { RefreshBalancesButton } from "./refresh-balances-button";

const STATUS = {
  low: { label: "Abaixo do mínimo", className: "bg-destructive/10 text-destructive" },
  ok: { label: "Dentro do mínimo", className: "bg-emerald-100 text-emerald-800" },
  unset: { label: "Sem mínimo definido", className: "bg-muted text-muted-foreground" },
} as const;

export async function BalanceWidget() {
  const rows = await clientBalances(getDb());
  const lowClients = rows.filter((r) => r.status === "low");
  const oldest = rows.length ? new Date(Math.min(...rows.map((r) => (r.updatedAt ?? new Date()).getTime()))) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Saldo disponível por cliente</CardTitle>
        <CardDescription>
          Saldo no PortaOne, somando os locais de cada cliente (pré e pós-pago). O serviço é suspenso por local, então o alerta compara o saldo mínimo
          com o MENOR saldo entre os locais.
          {oldest && <> Atualizado em {formatSaoPaulo(oldest).slice(0, 16)}.</>}
        </CardDescription>
        <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
          <RefreshBalancesButton />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {lowClients.length > 0 && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {lowClients.length === 1 ? "1 cliente tem" : `${lowClients.length} clientes têm`} local com saldo abaixo do mínimo:{" "}
              <strong>{lowClients.map((c) => c.name).join(", ")}</strong>. Vale recarregar para evitar a suspensão do serviço.
            </span>
          </p>
        )}
        {rows.length === 0 ? (
          <EmptyState icon={Wallet} title="Nenhum cliente com locais vinculados" description="Vincule customers do PortaOne aos clientes para acompanhar o saldo." />
        ) : (
          <div className="divide-y rounded-lg border">
            {rows.map((c) => (
              <ClientRow key={c.clientId} c={c} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ClientRow({ c }: { c: ClientBalance }) {
  const st = STATUS[c.status];
  return (
    <details className="group">
      <summary className="grid cursor-pointer list-none grid-cols-[1.4rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.2fr)] items-center gap-3 px-3 py-3 text-sm hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{c.name}</span>
          <Badge variant="secondary" className={cn("shrink-0 border-0", c.billingType === "postpaid" ? "bg-amber-100 text-amber-800" : "bg-accent text-accent-foreground")}>
            {BILLING_LABEL[c.billingType]}
          </Badge>
        </span>
        <span>
          <span className="block text-xs text-muted-foreground">Saldo total</span>
          <span className="font-semibold tabular-nums">{formatBRL(c.total)}</span>
        </span>
        <span className="min-w-0">
          <span className="block text-xs text-muted-foreground">Menor saldo por local</span>
          <span className={cn("block truncate tabular-nums", c.status === "low" && "font-medium text-destructive")}>
            {c.lowest ? `${formatBRL(c.lowest.available!)} · ${c.lowest.name}` : "—"}
          </span>
        </span>
        <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-right">
          <Badge variant="secondary" className={cn("border-0", st.className)}>
            {st.label}
            {c.status === "low" && ` (${c.belowCount} ${c.belowCount === 1 ? "local" : "locais"})`}
          </Badge>
          {c.minBalance !== null && <span className="text-xs text-muted-foreground">mín. {formatBRL(c.minBalance)} por local</span>}
        </span>
      </summary>
      <div className="border-t bg-muted/20 px-3 py-2">
        <ul className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {c.locations.map((l) => {
            const below = c.minBalance !== null && l.available !== null && Number(l.available) < Number(c.minBalance);
            return (
              <li key={l.iCustomer} className="flex items-center justify-between gap-3 border-b border-dashed py-1 last:border-0">
                <span className="truncate">{l.name}</span>
                <span className={cn("tabular-nums", below && "font-semibold text-destructive", l.available === null && "text-muted-foreground")}>
                  {l.available === null ? "sem saldo" : formatBRL(l.available)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
