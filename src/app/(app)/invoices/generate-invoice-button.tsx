"use client";

import { useTransition } from "react";
import { FilePlus2, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { generateInvoiceAction } from "./actions";

export function GenerateInvoiceButton({
  clientId,
  year,
  month,
  regenerate = false,
}: {
  clientId: string;
  year: number;
  month: number;
  regenerate?: boolean;
}) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant={regenerate ? "ghost" : "outline"}
      disabled={pending}
      title={regenerate ? "Cria uma nova versão da conta (a anterior fica guardada)" : "Gera a conta deste período agora"}
      onClick={() =>
        start(async () => {
          const r = await generateInvoiceAction(clientId, year, month, regenerate);
          if (r.ok) toast.success(r.revision > 1 ? `Versão ${r.revision} da conta gerada.` : "Conta gerada.");
          else toast.error(r.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : regenerate ? <RotateCcw /> : <FilePlus2 />}
      {pending ? "Gerando…" : regenerate ? "Regerar" : "Gerar conta"}
    </Button>
  );
}
