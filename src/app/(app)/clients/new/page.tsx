import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth-server";
import { ClientForm } from "../client-form";
import { createClientAction } from "../actions";

export default async function NewClientPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Novo cliente" description="Depois de criar, vincule os locais de acesso a customers do PortaOne." />
      <Card className="max-w-2xl">
        <CardContent>
          <ClientForm action={createClientAction} submitLabel="Criar cliente" />
        </CardContent>
      </Card>
    </>
  );
}
