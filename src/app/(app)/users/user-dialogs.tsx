"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FormDialog, useFormDialog } from "@/components/form-dialog";
import { FormField } from "@/components/form-field";
import { SelectField } from "@/components/select-field";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ROLE_LABEL } from "@/features/auth/roles";
import { createUserAction, deleteUserAction, resetPasswordAction, updateUserAction, type UserActionState } from "./actions";

type UserLite = { id: string; name: string; email: string; role: "admin" | "common" };

const ROLE_OPTIONS = [
  { value: "common", label: ROLE_LABEL.common },
  { value: "admin", label: ROLE_LABEL.admin },
];

/** Quando a ação conclui: avisa, fecha o modal. */
function useOnSuccess(state: UserActionState, message: string) {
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

const ErrorBox = ({ message }: { message?: string }) =>
  message ? (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  ) : null;

function UserFields({ defaults, withPassword }: { defaults?: UserLite; withPassword?: boolean }) {
  return (
    <>
      <FormField label="Nome" htmlFor="name">
        <Input id="name" name="name" required defaultValue={defaults?.name} className="h-9" autoComplete="off" />
      </FormField>
      <FormField label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" required defaultValue={defaults?.email} className="h-9" autoComplete="off" />
      </FormField>
      <FormField label="Tipo de acesso" htmlFor="role" hint="Administradores também gerenciam usuários. Usuários comuns usam todo o resto.">
        <SelectField id="role" name="role" options={ROLE_OPTIONS} defaultValue={defaults?.role ?? "common"} />
      </FormField>
      {withPassword && (
        <FormField label="Senha inicial" htmlFor="password" hint="Mínimo de 8 caracteres.">
          <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="h-9" />
        </FormField>
      )}
    </>
  );
}

function CreateUserForm() {
  const [state, action, pending] = useActionState(createUserAction, {});
  useOnSuccess(state, "Usuário criado.");
  return (
    <form action={action} className="grid gap-4">
      <UserFields withPassword />
      <ErrorBox message={state.error} />
      <Footer pending={pending} submit="Criar usuário" />
    </form>
  );
}

export function CreateUserDialog() {
  return (
    <FormDialog
      trigger={<Button size="lg"><Plus /> Novo usuário</Button>}
      title="Novo usuário"
      description="A pessoa entra com o e-mail e a senha inicial definidos aqui."
    >
      <CreateUserForm />
    </FormDialog>
  );
}

function EditUserForm({ user }: { user: UserLite }) {
  const [state, action, pending] = useActionState(updateUserAction.bind(null, user.id), {});
  useOnSuccess(state, "Usuário atualizado.");
  return (
    <form action={action} className="grid gap-4">
      <UserFields defaults={user} />
      <ErrorBox message={state.error} />
      <Footer pending={pending} submit="Salvar alterações" />
    </form>
  );
}

export function EditUserDialog({ user }: { user: UserLite }) {
  return (
    <FormDialog
      trigger={<Button variant="ghost" size="icon-sm" title="Editar" aria-label={`Editar ${user.name}`}><Pencil /></Button>}
      title="Editar usuário"
      description={user.email}
    >
      <EditUserForm user={user} />
    </FormDialog>
  );
}

function ResetPasswordForm({ user }: { user: UserLite }) {
  const [state, action, pending] = useActionState(resetPasswordAction.bind(null, user.id), {});
  useOnSuccess(state, "Senha redefinida. As sessões desse usuário foram encerradas.");
  return (
    <form action={action} className="grid gap-4">
      <FormField label="Nova senha" htmlFor="new-password" hint="Mínimo de 8 caracteres. As sessões abertas desse usuário são encerradas.">
        <Input id="new-password" name="password" type="password" required minLength={8} autoComplete="new-password" className="h-9" />
      </FormField>
      <ErrorBox message={state.error} />
      <Footer pending={pending} submit="Redefinir senha" />
    </form>
  );
}

export function ResetPasswordDialog({ user }: { user: UserLite }) {
  return (
    <FormDialog
      trigger={<Button variant="ghost" size="icon-sm" title="Redefinir senha" aria-label={`Redefinir a senha de ${user.name}`}><KeyRound /></Button>}
      title="Redefinir senha"
      description={`${user.name} · ${user.email}`}
    >
      <ResetPasswordForm user={user} />
    </FormDialog>
  );
}

function DeleteUserForm({ user }: { user: UserLite }) {
  const dialog = useFormDialog();
  const [pending, start] = useTransition();
  const [state, setState] = useState<UserActionState>({});

  function confirm() {
    start(async () => {
      const res = await deleteUserAction(user.id);
      setState(res);
      if (res.ok) {
        toast.success("Usuário excluído.");
        dialog?.close();
      }
    });
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        O acesso de <strong className="text-foreground">{user.name}</strong> é removido imediatamente e isso não pode ser desfeito. Os relatórios já gerados continuam registrados.
      </p>
      <ErrorBox message={state.error} />
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" className="h-9" onClick={() => dialog?.close()}>Cancelar</Button>
        <Button type="button" variant="destructive" size="lg" className="h-9 px-4" onClick={confirm} disabled={pending}>
          {pending ? "Excluindo…" : "Excluir usuário"}
        </Button>
      </DialogFooter>
    </div>
  );
}

export function DeleteUserDialog({ user, isSelf }: { user: UserLite; isSelf: boolean }) {
  return (
    <FormDialog
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          title={isSelf ? "Você não pode excluir o próprio usuário" : "Excluir"}
          aria-label={`Excluir ${user.name}`}
          disabled={isSelf}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 />
        </Button>
      }
      title="Excluir usuário?"
    >
      <DeleteUserForm user={user} />
    </FormDialog>
  );
}
