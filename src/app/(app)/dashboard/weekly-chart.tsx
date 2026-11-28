"use client";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatBRL } from "@/lib/money";

export type WeekBar = {
  label: string;
  previous: number | null;
  current: number | null;
  previousRange: string | null;
  currentRange: string | null;
  inProgress: boolean;
  daysElapsed: number;
  previousSameDays: number | null;
};

const compact = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;

const pct = (cur: number, base: number) => {
  if (base <= 0) return null;
  const p = ((cur - base) / base) * 100;
  return `${p >= 0 ? "+" : "−"}${Math.abs(p).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
};

export function WeeklyChart({ data, currentLabel, previousLabel }: { data: WeekBar[]; currentLabel: string; previousLabel: string }) {
  const config = {
    previous: { label: previousLabel, color: "oklch(0.8 0.08 264)" },
    current: { label: currentLabel, color: "var(--primary)" },
  } satisfies ChartConfig;

  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <BarChart data={data} margin={{ top: 20, right: 12, left: 4, bottom: 0 }} barGap={4}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={compact} allowDecimals={false} />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<WeekTooltip currentLabel={currentLabel} previousLabel={previousLabel} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="previous" fill="var(--color-previous)" radius={[4, 4, 0, 0]}>
          <LabelList dataKey="previous" position="top" formatter={(v: unknown) => (typeof v === "number" ? compact(v) : "")} className="fill-muted-foreground text-[11px]" />
        </Bar>
        <Bar dataKey="current" fill="var(--color-current)" radius={[4, 4, 0, 0]}>
          {data.map((d, i) => (
            <Cell key={i} fill="var(--color-current)" fillOpacity={d.inProgress ? 0.5 : 1} stroke={d.inProgress ? "var(--color-current)" : "none"} strokeDasharray={d.inProgress ? "4 3" : undefined} />
          ))}
          <LabelList dataKey="current" position="top" formatter={(v: unknown) => (typeof v === "number" ? compact(v) : "")} className="fill-foreground text-[11px] font-medium" />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

type TipProps = { active?: boolean; payload?: { payload: WeekBar }[]; currentLabel: string; previousLabel: string };

function WeekTooltip({ active, payload, currentLabel, previousLabel }: TipProps) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  const base = d.inProgress ? d.previousSameDays : d.previous;
  const variation = d.current !== null && base !== null ? pct(d.current, base) : null;
  return (
    <div className="grid min-w-52 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-2 text-xs shadow-xl">
      <p className="font-medium">{d.label}</p>
      {d.previous !== null && (
        <Row dot="var(--color-previous)" title={previousLabel} sub={d.previousRange} value={formatBRL(String(d.previous))} />
      )}
      {d.current !== null && (
        <Row dot="var(--color-current)" title={currentLabel} sub={d.currentRange} value={formatBRL(String(d.current))} />
      )}
      {d.inProgress && (
        <p className="text-muted-foreground">
          Em andamento ({d.daysElapsed} de 7 dias).
          {d.previousSameDays !== null && <> Nos mesmos {d.daysElapsed} dias do mês anterior: <span className="font-medium text-foreground tabular-nums">{formatBRL(String(d.previousSameDays))}</span>.</>}
        </p>
      )}
      {variation && (
        <p className="border-t pt-1.5 text-muted-foreground">
          Variação{d.inProgress ? " (mesmos dias)" : ""}: <span className="font-medium text-foreground">{variation}</span>
        </p>
      )}
    </div>
  );
}

function Row({ dot, title, sub, value }: { dot: string; title: string; sub: string | null; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="flex items-start gap-1.5">
        <span className="mt-1 size-2 shrink-0 rounded-full" style={{ background: dot }} />
        <span>
          {title}
          {sub && <span className="block text-muted-foreground">{sub}</span>}
        </span>
      </span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}
