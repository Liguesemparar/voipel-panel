"use client";

import { useActionState, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { FormDialog, useFormDialog } from "@/components/form-dialog";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createApiTokenAction, revokeApiTokenAction } from "./api-token-actions";

const ErrorBox = ({ message }: { message?: string }) =>
  message ? (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  ) : null;

function CreateApiTokenForm() {
  const dialog = useFormDialog();
  const [state, action, pending] = useActionState(createApiTokenAction, {});

  // Criado: mostra o token uma única vez (depois disso só o hash existe).
  if (state.token) {
    return (
      <div className="grid gap-4">
        <p className="text-sm text-muted-foreground">
          Copie o token agora e guarde em local seguro: por segurança ele <strong className="text-foreground">não será exibido novamente</strong>.
        </p>
        <div className="flex items-center gap-2">
          <Input readOnly value={state.token} aria-label="Token criado" onFocus={(e) => e.currentTarget.select()} className="h-9 min-w-0 flex-1 font-mono text-xs" />
          <CopyButton value={state.token} />
        </div>
        <DialogFooter>
          <Button type="button" size="lg" className="h-9 px-4" onClick={() => dialog?.close()}>
            Concluir
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4">
      <FormField label="Nome" htmlFor="token-name" hint="Para você identificar quem usa, por exemplo “PBX principal”.">
        <Input id="token-name" name="name" required maxLength={60} className="h-9" autoComplete="off" />
      </FormField>
      <ErrorBox message={state.error} />
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" className="h-9" onClick={() => dialog?.close()}>
          Cancelar
        </Button>
        <Button type="submit" size="lg" className="h-9 px-4" disabled={pending}>
          {pending ? "Criando…" : "Criar token"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CreateApiTokenDialog() {
  return (
    <FormDialog
      trigger={<Button size="lg"><Plus /> Novo token</Button>}
      title="Novo token de API"
      description="O token dá acesso de leitura à franquia das linhas. Você o vê uma única vez."
      className="sm:max-w-lg"
    >
      <CreateApiTokenForm />
    </FormDialog>
  );
}

function RevokeApiTokenForm({ token }: { token: { id: string; name: string } }) {
  const dialog = useFormDialog();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();

  function confirm() {
    start(async () => {
      const res = await revokeApiTokenAction(token.id);
      if (res.ok) {
        toast.success("Token revogado.");
        dialog?.close();
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Quem usa o token <strong className="text-foreground">{token.name}</strong> perde o acesso imediatamente. Isso não pode ser desfeito: para voltar, crie um token novo.
      </p>
      <ErrorBox message={error} />
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" className="h-9" onClick={() => dialog?.close()}>
          Cancelar
        </Button>
        <Button type="button" variant="destructive" size="lg" className="h-9 px-4" onClick={confirm} disabled={pending}>
          {pending ? "Revogando…" : "Revogar token"}
        </Button>
      </DialogFooter>
    </div>
  );
}

export function RevokeApiTokenDialog({ token }: { token: { id: string; name: string } }) {
  return (
    <FormDialog
      trigger={
        <Button variant="ghost" size="icon-sm" title="Revogar" aria-label={`Revogar ${token.name}`} className="text-muted-foreground hover:text-destructive">
          <Trash2 />
        </Button>
      }
      title="Revogar token?"
    >
      <RevokeApiTokenForm token={token} />
    </FormDialog>
  );
}
