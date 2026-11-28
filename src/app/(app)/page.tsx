import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth-server";
import { ConsumptionWidget } from "./dashboard/consumption-widget";
import { WeeklyWidget } from "./dashboard/weekly-widget";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Início" description="Visão geral do consumo dos clientes." />
      <div className="space-y-6">
        <ConsumptionWidget />
        <WeeklyWidget />
      </div>
    </>
  );
}
