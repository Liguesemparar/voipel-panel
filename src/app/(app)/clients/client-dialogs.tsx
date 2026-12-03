"use client";

import { useActionState, useEffect, useRef } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { FormDialog, useFormDialog } from "@/components/form-dialog";
import { FormField } from "@/components/form-field";
import { SelectField } from "@/components/select-field";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { BILLING_LABEL } from "@/features/clients/billing";
import { createClientAction, updateClientAction, type ActionState } from "./actions";

type ClientLite = {
  id: string;
  name: string;
  periodStartDay: number;
  dueOffsetDays: number;
  notes: string | null;
  active: boolean;
  billingType: "prepaid" | "postpaid";
  minBalance: string | null;
  email: string | null;
};

const TYPE_OPTIONS = [
  { value: "prepaid", label: BILLING_LABEL.prepaid },
  { value: "postpaid", label: BILLING_LABEL.postpaid },
];

function useOnSuccess(state: ActionState, message: string) {
  const dialog = useFormDialog();
  const close = useRef(dialog?.close);
  close.current = dialog?.close;
  useEffect(() => {
    if (state.ok) {
      toast.success(message);
      close.current?.();
    }
  }, [state, message]);
}

function Footer({ pending, submit }: { pending: boolean; submit: string }) {
  const dialog = useFormDialog();
  return (
    <DialogFooter>
      <Button type="button" variant="outline" size="lg" className="h-9" onClick={() => dialog?.close()}>
        Cancelar
      </Button>
      <Button type="submit" size="lg" className="h-9 px-4" disabled={pending}>
        {pending ? "Salvando…" : submit}
      </Button>
    </DialogFooter>
  );
}

function Fields({ defaults, withActive }: { defaults?: ClientLite; withActive?: boolean }) {
  return (
    <>
      <FormField label="Nome do cliente" htmlFor="client-name">
        <Input id="client-name" name="name" required defaultValue={defaults?.name} className="h-9" autoComplete="off" />
      </FormField>
      <FormField label="E-mail para envio da conta" htmlFor="client-email" hint="Para onde a conta mensal será enviada (envio automático na próxima etapa). Opcional por enquanto.">
        <Input id="client-email" name="email" type="email" defaultValue={defaults?.email ?? ""} className="h-9" autoComplete="off" placeholder="financeiro@empresa.com.br" />
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Tipo de cliente" htmlFor="billingType" hint="Pós-pago: uso ilimitado, acerto no fim do mês.">
          <SelectField id="billingType" name="billingType" options={TYPE_OPTIONS} defaultValue={defaults?.billingType ?? "prepaid"} />
        </FormField>
        <FormField label="Saldo mínimo por local (R$)" htmlFor="minBalance" hint="Opcional. Abaixo disso, a home alerta.">
          <Input id="minBalance" name="minBalance" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={defaults?.minBalance ?? ""} className="h-9" placeholder="ex.: 30" />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Período começa no dia" htmlFor="periodStartDay" hint="De 1 a 28.">
          <Input id="periodStartDay" name="periodStartDay" type="number" min={1} max={28} required defaultValue={defaults?.periodStartDay ?? 1} className="h-9" />
        </FormField>
        <FormField label="Vencimento (dias)" htmlFor="dueOffsetDays" hint="Dias após o fim do período (0 a 30). Só vale para cliente pós-pago; a conta de pré-pago sai sem vencimento.">
          <Input id="dueOffsetDays" name="dueOffsetDays" type="number" min={0} max={30} required defaultValue={defaults?.dueOffsetDays ?? 7} className="h-9" />
        </FormField>
      </div>
      <FormField label="Observações" htmlFor="notes">
        <Textarea id="notes" name="notes" rows={3} defaultValue={defaults?.notes ?? ""} />
      </FormField>
      {withActive && (
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
          <div className="space-y-0.5">
            <Label htmlFor="client-active">Cliente ativo</Label>
            <p className="text-xs text-muted-foreground">Clientes inativos não aparecem na escolha de relatórios.</p>
          </div>
          <Switch id="client-active" name="active" defaultChecked={defaults?.active ?? true} />
        </div>
      )}
    </>
  );
}

const ErrorBox = ({ message }: { message?: string }) =>
  message ? (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  ) : null;

function CreateClientForm() {
  const [state, action, pending] = useActionState(createClientAction, {});
  return (
    <form action={action} className="grid gap-4">
      <Fields />
      <ErrorBox message={state.error} />
      <Footer pending={pending} submit="Criar cliente" />
    </form>
  );
}

export function CreateClientDialog({ variant = "default" }: { variant?: "default" | "outline" }) {
  return (
    <FormDialog
      trigger={<Button size="lg" variant={variant}><Plus /> Novo cliente</Button>}
      title="Novo cliente"
      description="Depois de criar, vincule os locais de acesso a customers do PortaOne."
    >
      <CreateClientForm />
    </FormDialog>
  );
}

function EditClientForm({ client }: { client: ClientLite }) {
  const [state, action, pending] = useActionState(updateClientAction.bind(null, client.id), {});
  useOnSuccess(state, "Cliente atualizado.");
  return (
    <form action={action} className="grid gap-4">
      <Fields defaults={client} withActive />
      <ErrorBox message={state.error} />
      <Footer pending={pending} submit="Salvar alterações" />
    </form>
  );
}

export function EditClientDialog({ client }: { client: ClientLite }) {
  return (
    <FormDialog
      trigger={<Button size="lg" variant="outline"><Pencil /> Editar cliente</Button>}
      title="Editar cliente"
      description="Período, vencimento e situação do cliente. Os locais de acesso ficam em “Locais”."
    >
      <EditClientForm client={client} />
    </FormDialog>
  );
}
