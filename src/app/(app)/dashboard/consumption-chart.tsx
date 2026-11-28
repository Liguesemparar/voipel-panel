"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatBRL } from "@/lib/money";

export type ChartDay = { day: number; current: number | null; previous: number | null };

const compact = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`);

/** Linha do mês atual (forte) sobre a do mês anterior (clara), alinhadas pelo dia do mês. */
export function ConsumptionChart({ data, currentLabel, previousLabel }: { data: ChartDay[]; currentLabel: string; previousLabel: string }) {
  const config = {
    current: { label: currentLabel, color: "var(--primary)" },
    previous: { label: previousLabel, color: "oklch(0.8 0.08 264)" },
  } satisfies ChartConfig;

  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" />
        <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={compact} allowDecimals={false} />
        <ChartTooltip
          cursor={{ strokeDasharray: "4 4" }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => `Dia ${payload?.[0]?.payload?.day ?? ""}`}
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
        <Line dataKey="previous" type="monotone" stroke="var(--color-previous)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        <Line dataKey="current" type="monotone" stroke="var(--color-current)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} />
      </LineChart>
    </ChartContainer>
  );
}
