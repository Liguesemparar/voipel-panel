import { PageHeader } from "@/components/page-header";
import { getDb } from "@/db/client";
import { DEFAULT_REPORT_SETTINGS, getReportSettings } from "@/features/settings/report-settings";
import { requireUser } from "@/lib/auth-server";
import { ReportSettingsForm } from "./report-settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireUser();
  const current = await getReportSettings(getDb());
  return (
    <>
      <PageHeader title="Configurações" description="Aparência dos relatórios em PDF enviados aos clientes." />
      <ReportSettingsForm initial={current} defaults={DEFAULT_REPORT_SETTINGS} />
    </>
  );
}
