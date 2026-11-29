import { AlertTriangle, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { BILLING_LABEL } from "@/features/clients/billing";
import { clientBalances, lowBalanceClients, type ClientBalance } from "@/features/dashboard/balances";
import { formatBRL } from "@/lib/money";
import { RefreshBalancesButton } from "../balances/refresh-balances-button";

/** Alerta da home: só os clientes com saldo abaixo do mínimo. A lista completa de saldos fica na tela Saldos. */
export async function LowBalanceWidget() {
  return <LowBalanceCard clients={lowBalanceClients(await clientBalances(getDb()))} />;
}

/** Só existe quando há cliente abaixo do mínimo: sem alertas não renderiza nada (a home é um painel de ação). */
export function LowBalanceCard({ clients }: { clients: ClientBalance[] }) {
  if (clients.length === 0) return null;

  return (
    <Card className="gap-0 bg-destructive/5 py-0 ring-destructive/30">
      <CardHeader className="border-b border-destructive/20 py-4">
        <CardTitle className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="size-4" aria-hidden /> Saldo abaixo do mínimo
          <Badge variant="destructive" className="tabular-nums">
            {clients.length}
          </Badge>
        </CardTitle>
        <CardDescription>
          {clients.length === 1 ? "1 cliente tem" : `${clients.length} clientes têm`} local com saldo abaixo do mínimo configurado. O serviço do local é suspenso
          quando o saldo acaba, então vale recarregar.
        </CardDescription>
        <CardAction>
          <RefreshBalancesButton />
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        <ul className="divide-y divide-destructive/15">
          {clients.map((c) => (
            <li key={c.clientId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium">{c.name}</span>
                <Badge variant="secondary" className="shrink-0 border-0 bg-muted text-muted-foreground">
                  {BILLING_LABEL[c.billingType]}
                </Badge>
              </span>
              <span className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <span>
                  <span className="block text-xs text-muted-foreground">Menor saldo</span>
                  <span className="font-semibold text-destructive tabular-nums">{c.lowest ? formatBRL(c.lowest.available!) : "—"}</span>
                  {c.lowest && <span className="text-muted-foreground"> · {c.lowest.name}</span>}
                </span>
                <span>
                  <span className="block text-xs text-muted-foreground">
                    {c.belowCount} {c.belowCount === 1 ? "local abaixo" : "locais abaixo"}
                  </span>
                  <span className="text-muted-foreground tabular-nums">{c.minBalance !== null ? `mín. ${formatBRL(c.minBalance)} por local` : ""}</span>
                </span>
                <Link href={`/clients/${c.clientId}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  Ver cliente <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </span>
            </li>
          ))}
        </ul>
        <div className="border-t border-destructive/20 px-4 py-3 text-sm">
          <Link href="/balances" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            Ver todos os saldos <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
