import { BarChart3, TrendingDown, TrendingUp } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { dailyConsumption } from "@/features/dashboard/consumption";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ConsumptionChart, type ChartDay } from "./consumption-chart";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function ConsumptionWidget() {
  const d = await dailyConsumption(getDb());
  const empty = Number(d.current.total) === 0 && Number(d.previous.total) === 0;

  const days = Math.max(d.current.points.length, d.previous.points.length);
  const data: ChartDay[] = Array.from({ length: days }, (_, i) => ({
    day: i + 1,
    current: d.current.points[i] ? Number(d.current.points[i].amount) : null,
    previous: d.previous.points[i] ? Number(d.previous.points[i].amount) : null,
  }));

  const pct = d.variationPct;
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
          label="Variação"
          hint={pct === null ? "sem consumo no mês anterior para comparar" : "sobre o mesmo período do mês anterior"}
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
          <CardTitle>Consumo diário — todos os clientes</CardTitle>
          <CardDescription>
            Valor em R$ das chamadas efetuadas por dia, somando os locais vinculados. Ajustes e pagamentos não entram.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ConsumptionChart data={data} currentLabel={cap(d.current.label)} previousLabel={cap(d.previous.label)} />
          <p className="text-xs text-muted-foreground">
            O último ponto do mês atual é o dia de hoje, ainda em andamento: o valor sobe a cada sincronização (de hora em hora). Os dias seguem o horário de Brasília.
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
