import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth-server";
import { ConsumptionWidget } from "./dashboard/consumption-widget";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Início" description="Visão geral do consumo dos clientes." />
      <div className="grid gap-6">
        <ConsumptionWidget />
      </div>
    </>
  );
}
