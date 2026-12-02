import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getDb } from "@/db/client";
import { DEFAULT_REPORT_SETTINGS, getReportSettings } from "@/features/settings/report-settings";
import { requireUser } from "@/lib/auth-server";
import { ApiAccessTab } from "./api-access-tab";
import { ReportSettingsForm } from "./report-settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const current = await getReportSettings(getDb());
  const reportForm = <ReportSettingsForm initial={current} defaults={DEFAULT_REPORT_SETTINGS} />;

  // A API externa (tokens) é só para administradores; os demais veem apenas a aparência das contas.
  if (user.role !== "admin") {
    return (
      <>
        <PageHeader title="Configurações" description="Aparência das contas em PDF enviadas aos clientes." />
        {reportForm}
      </>
    );
  }

  return (
    <>
      <PageHeader title="Configurações" description="Aparência das contas em PDF e acesso à API externa." />
      <Tabs defaultValue="reports">
        <TabsList>
          <TabsTrigger value="reports">Relatórios em PDF</TabsTrigger>
          <TabsTrigger value="api">API externa</TabsTrigger>
        </TabsList>
        {/* keepMounted: o que foi digitado no formulário não se perde ao visitar a outra aba. */}
        <TabsContent value="reports" keepMounted className="pt-4">
          {reportForm}
        </TabsContent>
        <TabsContent value="api" className="pt-4">
          <ApiAccessTab />
        </TabsContent>
      </Tabs>
    </>
  );
}
