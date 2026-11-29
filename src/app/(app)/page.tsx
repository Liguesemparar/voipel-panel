import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth-server";
import { PendingInvoicesWidget } from "./dashboard/pending-invoices-widget";
import { ConsumptionWidget } from "./dashboard/consumption-widget";
import { FranchiseWidget, FranchiseWidgetSkeleton } from "./dashboard/franchise-widget";
import { LowBalanceWidget } from "./dashboard/low-balance-widget";
import { WeeklyWidget } from "./dashboard/weekly-widget";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Início" description="O que precisa de ação agora e a visão geral do negócio." />
      <div className="space-y-6">
        <PendingInvoicesWidget />
        <LowBalanceWidget />
        {/* Portal externo: em Suspense para a home abrir na hora, sem esperar a resposta do portal DC. */}
        <Suspense fallback={<FranchiseWidgetSkeleton />}>
          <FranchiseWidget />
        </Suspense>
        <ConsumptionWidget />
        <WeeklyWidget />
      </div>
    </>
  );
}
