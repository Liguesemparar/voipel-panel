import Link from "next/link";
import { Mail, MapPin } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { BILLING_LABEL, type BillingType } from "@/features/clients/billing";
import { EditClientDialog } from "./client-dialogs";

type Client = {
  id: string;
  name: string;
  periodStartDay: number;
  dueOffsetDays: number;
  notes: string | null;
  active: boolean;
  billingType: BillingType;
  minBalance: string | null;
  email: string | null;
};

/** Cabeçalho comum às abas do cliente (XDR e Contas). */
export function ClientHeader({ client, locationCount }: { client: Client; locationCount: number }) {
  return (
    <PageHeader
      title={client.name}
      description={`${BILLING_LABEL[client.billingType]} · período a partir do dia ${client.periodStartDay}${client.billingType === "postpaid" ? ` · vencimento ${client.dueOffsetDays} dias após o fim` : ""} · ${locationCount} ${locationCount === 1 ? "local" : "locais"}${client.email ? ` · ${client.email}` : ""}`}
      actions={
        <>
          <Link href={`/clients/${client.id}/locations`} className={buttonVariants({ variant: "outline", size: "lg" })}>
            <MapPin /> Locais
          </Link>
          <EditClientDialog client={client} />
        </>
      }
    />
  );
}

export function MissingEmailNote() {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
      <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>Este cliente ainda não tem e-mail cadastrado. Cadastre em “Editar cliente” para o envio automático da conta (próxima etapa).</span>
    </p>
  );
}
