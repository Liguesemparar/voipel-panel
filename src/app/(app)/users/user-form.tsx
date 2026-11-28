"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UserActionState } from "./actions";

export const ROLE_LABEL = { admin: "Administrador", common: "Comum" } as const;

type Props = {
  action: (prev: UserActionState, form: FormData) => Promise<UserActionState>;
  defaults?: { name: string; email: string; role: "admin" | "common" };
  withPassword?: boolean;
  submitLabel: string;
};

export function UserForm({ action, defaults, withPassword, submitLabel }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="name">Nome</Label>
          <Input id="name" name="name" required defaultValue={defaults?.name} className="h-9" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" name="email" type="email" required defaultValue={defaults?.email} className="h-9" autoComplete="off" />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="role">Tipo</Label>
          <select
            id="role"
            name="role"
            defaultValue={defaults?.role ?? "common"}
            className="h-9 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="common">{ROLE_LABEL.common} — usa o painel, sem gestão de usuários</option>
            <option value="admin">{ROLE_LABEL.admin} — também gerencia usuários</option>
          </select>
        </div>
        {withPassword && (
          <div className="grid gap-1.5">
            <Label htmlFor="password">Senha inicial</Label>
            <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="h-9" />
          </div>
        )}
      </div>
      {state.error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Alterações salvas.</p>}
      <div>
        <Button type="submit" size="lg" className="h-9 px-4" disabled={pending}>{pending ? "Salvando…" : submitLabel}</Button>
      </div>
    </form>
  );
}

export function PasswordForm({ action }: { action: (prev: UserActionState, form: FormData) => Promise<UserActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex max-w-md flex-wrap items-end gap-2">
      <div className="grid flex-1 gap-1.5">
        <Label htmlFor="new-password">Nova senha</Label>
        <Input id="new-password" name="password" type="password" required minLength={8} autoComplete="new-password" className="h-9" />
      </div>
      <Button type="submit" variant="secondary" size="lg" className="h-9" disabled={pending}>{pending ? "Salvando…" : "Redefinir senha"}</Button>
      {state.error && <p role="alert" className="w-full rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      {state.ok && <p role="status" className="w-full rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Senha redefinida. As sessões abertas desse usuário foram encerradas.</p>}
    </form>
  );
}
