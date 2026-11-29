import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth-server";
import { PendingInvoicesWidget } from "./dashboard/pending-invoices-widget";
import { BalanceWidget } from "./dashboard/balance-widget";
import { ConsumptionWidget } from "./dashboard/consumption-widget";
import { WeeklyWidget } from "./dashboard/weekly-widget";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Início" description="Saldo e consumo dos clientes." />
      <div className="space-y-6">
        <PendingInvoicesWidget />
        <BalanceWidget />
        <ConsumptionWidget />
        <WeeklyWidget />
      </div>
    </>
  );
}
