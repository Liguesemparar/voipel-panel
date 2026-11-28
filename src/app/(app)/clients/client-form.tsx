"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "./actions";

type Props = {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  defaults?: { name: string; periodStartDay: number; dueOffsetDays: number; notes?: string | null; active?: boolean };
  submitLabel: string;
  showActive?: boolean;
};

export function ClientForm({ action, defaults, submitLabel, showActive }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="grid max-w-xl gap-4">
      <div className="grid gap-2">
        <Label htmlFor="name">Nome do cliente</Label>
        <Input id="name" name="name" required defaultValue={defaults?.name} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label htmlFor="periodStartDay">Período começa no dia (1–28)</Label>
          <Input id="periodStartDay" name="periodStartDay" type="number" min={1} max={28} required defaultValue={defaults?.periodStartDay ?? 1} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="dueOffsetDays">Vencimento (dias após o fim)</Label>
          <Input id="dueOffsetDays" name="dueOffsetDays" type="number" min={0} max={30} required defaultValue={defaults?.dueOffsetDays ?? 7} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="notes">Observações</Label>
        <Textarea id="notes" name="notes" defaultValue={defaults?.notes ?? ""} />
      </div>
      {showActive && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={defaults?.active ?? true} /> Cliente ativo
        </label>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-600">Salvo.</p>}
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Salvando…" : submitLabel}</Button>
      </div>
    </form>
  );
}
