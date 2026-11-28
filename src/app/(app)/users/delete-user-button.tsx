"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deleteUserAction } from "./actions";

export function DeleteUserButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function confirm() {
    start(async () => {
      const res = await deleteUserAction(id);
      if (res?.error) setError(res.error);
    });
  }

  return (
    <>
      <Button variant="destructive" size="lg" className="h-9" onClick={() => { setError(null); setOpen(true); }}>
        <Trash2 /> Excluir usuário
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {name}?</DialogTitle>
            <DialogDescription>O acesso é removido imediatamente e não pode ser desfeito. Os relatórios já gerados continuam registrados.</DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={confirm} disabled={pending}>{pending ? "Excluindo…" : "Excluir"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
