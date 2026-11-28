"use client";

import { CartesianGrid, Line, LineChart, ReferenceArea, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatBRL } from "@/lib/money";

export type ChartDay = { day: number; weekday: string; weekend: boolean; current: number | null; avg7: number | null };

const compact = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;

/** Consumo diário do mês atual (pontos) + média móvel de 7 dias; fins de semana sombreados. */
export function ConsumptionChart({ data, monthLabel }: { data: ChartDay[]; monthLabel: string }) {
  const config = {
    current: { label: `${monthLabel} (por dia)`, color: "var(--primary)" },
    avg7: { label: "Média móvel de 7 dias", color: "oklch(0.72 0.16 55)" },
  } satisfies ChartConfig;
  const n = data.length;

  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        {data.filter((d) => d.weekend).map((d) => (
          <ReferenceArea key={d.day} x1={d.day - 0.5} x2={d.day + 0.5} fill="var(--muted-foreground)" fillOpacity={0.09} stroke="none" ifOverflow="visible" />
        ))}
        <XAxis dataKey="day" type="number" domain={[0.5, n + 0.5]} ticks={data.map((d) => d.day)} tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" />
        <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={compact} allowDecimals={false} />
        <ChartTooltip
          cursor={{ strokeDasharray: "4 4" }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const p = payload?.[0]?.payload as ChartDay | undefined;
                return p ? `${p.weekday}, dia ${p.day}` : "";
              }}
              formatter={(value, name) => (
                <div className="flex w-full items-center justify-between gap-6">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: `var(--color-${String(name)})` }} />
                    {config[name as keyof typeof config]?.label}
                  </span>
                  <span className="font-medium tabular-nums">{formatBRL(String(value))}</span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Line dataKey="avg7" type="monotone" stroke="var(--color-avg7)" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} connectNulls={false} />
        <Line dataKey="current" type="monotone" stroke="var(--color-current)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} />
      </LineChart>
    </ChartContainer>
  );
}
