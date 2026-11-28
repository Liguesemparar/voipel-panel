import { AlertTriangle, BarChart3, TrendingDown, TrendingUp } from "lucide-react";
import { DateTime } from "luxon";
import { EmptyState } from "@/components/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { dailyConsumption } from "@/features/dashboard/consumption";
import { historyCoverage } from "@/features/sync/history";
import { formatSaoPaulo, historyStart, ZONE } from "@/lib/time";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ConsumptionChart, type ChartDay } from "./consumption-chart";
import { LoadHistoryButton } from "./load-history-button";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function ConsumptionWidget() {
  const now = new Date();
  const d = await dailyConsumption(getDb(), now);
  const since = historyStart(now);
  const coverage = await historyCoverage(getDb(), since);
  const empty = Number(d.current.total) === 0 && Number(d.previous.total) === 0;

  const nowSp = DateTime.fromJSDate(now, { zone: ZONE });
  const monthStart = nowSp.startOf("month");
  const data: ChartDay[] = Array.from({ length: monthStart.daysInMonth! }, (_, i) => {
    const day = i + 1;
    const date = monthStart.set({ day }).setLocale("pt-BR");
    const point = d.current.points[i];
    return {
      day,
      weekday: cap(date.toFormat("ccc").replace(".", "")),
      weekend: date.weekday >= 6,
      current: point ? Number(point.amount) : null,
      avg7: point ? Number(point.avg7) : null,
    };
  });

  const pct = d.businessDays.variationPct;
  const up = pct !== null && pct >= 0;

  if (empty) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Consumo diário — todos os clientes</CardTitle>
          <CardDescription>Valor em R$ das chamadas efetuadas por dia, somando os locais vinculados.</CardDescription>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={BarChart3}
            title="Ainda não há consumo para mostrar"
            description="Vincule customers do PortaOne como locais dos clientes e aguarde a sincronização para ver o consumo diário."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label={`${cap(d.current.label)} (até o dia ${d.throughDay})`} value={formatBRL(d.current.total)} hint="consumo acumulado no mês" />
        <StatCard label={`${cap(d.previous.label)} (dias 1 a ${d.throughDay})`} value={formatBRL(d.previous.samePeriodTotal)} hint="mesmo período do mês anterior" muted />
        <StatCard
          label="Variação por dia útil"
          hint={
            pct === null
              ? "sem consumo no mês anterior para comparar"
              : `média por dia útil: ${formatBRL(d.businessDays.current.average)} × ${formatBRL(d.businessDays.previous.average)} no mês anterior`
          }
          valueClassName={pct === null ? "text-muted-foreground" : up ? "text-emerald-600" : "text-destructive"}
          value={
            pct === null ? (
              "—"
            ) : (
              <span className="inline-flex items-center gap-1.5">
                {up ? <TrendingUp className="size-5" aria-hidden /> : <TrendingDown className="size-5" aria-hidden />}
                {up ? "+" : "−"}
                {Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
              </span>
            )
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Consumo diário — {cap(d.current.label)}</CardTitle>
          <CardDescription>
            Valor em R$ das chamadas efetuadas por dia, somando os locais vinculados (ajustes e pagamentos não entram). A linha laranja é a média
            móvel de 7 dias, que atenua a diferença entre dias úteis e fins de semana (sombreados).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {coverage.missing > 0 && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              <p className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {coverage.missing === coverage.total ? "Nenhum local tem" : `${coverage.missing} de ${coverage.total} locais não têm`} o histórico completo desde{" "}
                  {formatSaoPaulo(since).slice(0, 10)}: as semanas de {d.previous.label} podem estar incompletas no comparativo.
                </span>
              </p>
              <LoadHistoryButton />
            </div>
          )}
          <ConsumptionChart data={data} monthLabel={cap(d.current.label)} />
          <p className="text-xs text-muted-foreground">
            O último ponto é o dia de hoje, ainda em andamento: o valor sobe a cada sincronização (de hora em hora). Os dias seguem o horário de Brasília.
          </p>
        </CardContent>
      </Card>
    </>
  );
}

function StatCard({
  label,
  value,
  hint,
  muted,
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  hint: string;
  muted?: boolean;
  valueClassName?: string;
}) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className={cn("text-2xl font-semibold tabular-nums", muted && "text-muted-foreground", valueClassName)}>{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}
