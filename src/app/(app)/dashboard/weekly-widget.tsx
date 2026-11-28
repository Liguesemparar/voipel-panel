import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { weeklyComparison } from "@/features/dashboard/weekly";
import { WeeklyChart, type WeekBar } from "./weekly-chart";

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const range = (p: { start: string; end: string } | null) => (p ? `${dm(p.start)} a ${dm(p.end)}` : null);
const num = (v: string | undefined) => (v === undefined ? null : Number(v));

export async function WeeklyWidget() {
  const w = await weeklyComparison(getDb());
  const empty = w.weeks.every((r) => Number(r.current?.total ?? 0) === 0 && Number(r.previous?.total ?? 0) === 0);
  if (empty) return null;

  const data: WeekBar[] = w.weeks.map((r) => ({
    label: `Semana ${r.index}`,
    previous: num(r.previous?.total),
    current: num(r.current?.total),
    previousRange: range(r.previous),
    currentRange: range(r.current),
    inProgress: r.current?.status === "in_progress",
    daysElapsed: r.current?.daysElapsed ?? 0,
    previousSameDays: num(r.previousSameDays),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Comparativo semanal</CardTitle>
        <CardDescription>
          Consumo por semana (segunda a domingo), mês atual × mês anterior. Cada semana pertence ao mês em que cai a sua quinta-feira, então todas
          têm 7 dias completos e a 1ª se compara com a 1ª, a 2ª com a 2ª… A semana em andamento aparece mais clara; o balão compara com os mesmos
          dias do mês anterior.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <WeeklyChart data={data} currentLabel={w.currentLabel} previousLabel={w.previousLabel} />
      </CardContent>
    </Card>
  );
}
