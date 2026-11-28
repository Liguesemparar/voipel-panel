"use client";

import { useTransition } from "react";
import { DatabaseZap, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { loadHistoryAction } from "../sync/actions";

export function LoadHistoryButton({ variant = "outline", size = "sm" }: { variant?: "outline" | "default"; size?: "sm" | "lg" }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const { missing } = await loadHistoryAction();
          if (missing === 0) toast.info("Todos os locais já têm o histórico desde o mês anterior.");
          else toast.success(`Carregando o histórico de ${missing} ${missing === 1 ? "local" : "locais"}. Pode levar alguns minutos; atualize a página depois.`);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <DatabaseZap />}
      Carregar histórico
    </Button>
  );
}
