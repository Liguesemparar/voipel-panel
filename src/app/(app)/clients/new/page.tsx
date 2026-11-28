import { requireUser } from "@/lib/auth-server";
import { ClientForm } from "../client-form";
import { createClientAction } from "../actions";

export default async function NewClientPage() {
  await requireUser();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Novo cliente</h1>
      <ClientForm action={createClientAction} submitLabel="Criar cliente" />
    </div>
  );
}
