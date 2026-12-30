import { AlertTriangle, Gauge } from "lucide-react";
import { Fragment } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { getFranchise, type FranchiseWidgetData } from "@/features/franchise";
import type { AccountUsage } from "@/features/franchise/service";
import type { FranchiseLevel } from "@/features/franchise/usage";
import { describeUsage } from "@/features/franchise/view";
import { formatSaoPaulo } from "@/lib/time";
import { cn } from "@/lib/utils";

// O tema só tem tokens de "destrutivo"; para o nível de atenção seguimos o âmbar já usado nos outros status do painel.
const BAR: Record<FranchiseLevel, string> = {
  ok: "",
  warning: "[&_[data-slot=progress-indicator]]:bg-amber-500",
  critical: "[&_[data-slot=progress-indicator]]:bg-destructive",
  exhausted: "[&_[data-slot=progress-indicator]]:bg-destructive",
};

const BADGE: Record<FranchiseLevel, string> = {
  ok: "bg-accent text-accent-foreground",
  warning: "bg-amber-100 text-amber-800",
  critical: "bg-destructive/10 text-destructive",
  exhausted: "bg-destructive/10 text-destructive font-semibold",
};

const hhmm = (d: Date) => formatSaoPaulo(d).slice(11, 16);

export async function FranchiseWidget() {
  return <FranchiseCard data={await getFranchise()} />;
}

export function FranchiseWidgetSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Franquia de minutos das linhas DC</CardTitle>
        <CardDescription>Consultando o portal DC…</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-3 rounded-lg border p-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function FranchiseCard({ data }: { data: FranchiseWidgetData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Franquia de minutos das linhas DC</CardTitle>
        <CardDescription>Minutos de voz usados da franquia de cada linha, lidos do portal DC e atualizados a cada minuto.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Body data={data} />
      </CardContent>
    </Card>
  );
}

function Body({ data }: { data: FranchiseWidgetData }) {
  if (data.state === "not-configured") {
    const names = [...data.missing, ...data.invalid];
    return (
      <Alert>
        <Gauge />
        <AlertTitle>Portal DC não configurado</AlertTitle>
        <AlertDescription>
          {data.missing.length > 0 && <>Defina no ambiente: <strong>{data.missing.join(", ")}</strong>. </>}
          {data.invalid.length > 0 && <>Valor inválido em: <strong>{data.invalid.join(", ")}</strong>. </>}
          {names.length === 0 && "Faltam variáveis de ambiente."}
        </AlertDescription>
      </Alert>
    );
  }

  if (data.state === "unavailable") {
    return (
      <Alert variant="destructive">
        <AlertTriangle />
        <AlertTitle>{data.kind === "auth" ? "O portal DC recusou o login" : "Não foi possível consultar o portal DC"}</AlertTitle>
        <AlertDescription>
          {data.kind === "auth"
            ? "Confira PORTAONE_DC_LOGIN e PORTAONE_DC_PASSWORD (e PORTAONE_DC_ALTERNATIVE, se usar a segunda senha). Novas tentativas só em alguns minutos, para não bloquear a conta."
            : "Uma nova tentativa acontece em instantes."}{" "}
          Detalhe: {data.message}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      {data.stale && (
        <Alert>
          <AlertTriangle />
          <AlertTitle>Mostrando a última leitura ({hhmm(data.fetchedAt)})</AlertTitle>
          <AlertDescription>A atualização falhou: {data.refreshError}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.accounts.map((a) => (
          <AccountColumn key={a.account} a={a} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Atualizado às {hhmm(data.fetchedAt)} (horário de Brasília).</p>
    </>
  );
}

function AccountColumn({ a }: { a: AccountUsage }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <p className="text-sm font-medium break-words">
        <AccountName id={a.account} />
      </p>
      <Detail a={a} />
    </div>
  );
}

/** Se o nome não couber, quebra depois de "_" ou "-" (nunca no meio de uma palavra); o final do id é o que distingue as linhas. */
function AccountName({ id }: { id: string }) {
  return (
    <>
      {id.split(/(?<=[_-])/).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </>
  );
}

function Detail({ a }: { a: AccountUsage }) {
  if (a.status === "not-found") return <p className="text-sm text-muted-foreground">Conta não encontrada no portal DC.</p>;
  if (a.status === "no-franchise") return <p className="text-sm text-muted-foreground">Esta conta não tem franquia de minutos de voz.</p>;
  if (a.status === "error") return <p className="text-sm text-destructive">Falha ao consultar: {a.message}</p>;

  const v = describeUsage(a.usage);
  const level = a.usage.level;
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-3xl font-semibold tabular-nums">{v.usedLabel}</span>
        <span className="text-sm text-muted-foreground">{v.limitLabel}</span>
      </p>
      <Progress
        value={v.barValue}
        aria-label={`Franquia usada de ${a.account}: ${v.percentLabel}`}
        className={cn("[&_[data-slot=progress-track]]:h-2.5", BAR[level])}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <span className={cn("text-sm font-medium tabular-nums", (level === "critical" || level === "exhausted") && "text-destructive")}>
          {v.percentLabel} usado
        </span>
        <Badge variant="secondary" className={cn("border-0", BADGE[level])}>
          {v.levelLabel}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">{v.remainingLabel}</p>
      {(v.renewalLabel || v.blockLabel) && (
        <p className="text-xs text-muted-foreground">{[v.renewalLabel, v.blockLabel].filter(Boolean).join(" · ")}</p>
      )}
    </>
  );
}
