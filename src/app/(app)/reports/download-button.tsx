"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DownloadButton({ url, filename }: { url: string; filename: string }) {
  const [state, setState] = useState<{ pending: boolean; error?: string }>({ pending: false });

  async function onClick() {
    setState({ pending: true });
    try {
      const res = await fetch(url);
      if (!res.ok || !res.headers.get("content-type")?.includes("pdf")) {
        const body = await res.json().catch(() => null);
        setState({ pending: false, error: res.status === 401 ? "Sessão expirada. Entre novamente." : (body?.error ?? "Não foi possível gerar o PDF.") });
        return;
      }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
      setState({ pending: false });
    } catch {
      setState({ pending: false, error: "Falha de rede ao gerar o PDF." });
    }
  }

  return (
    <div className="space-y-2">
      <Button onClick={onClick} disabled={state.pending} size="lg" className="h-9 px-4">
        {state.pending ? <Loader2 className="animate-spin" /> : <Download />}
        {state.pending ? "Atualizando dados e gerando PDF…" : "Baixar PDF"}
      </Button>
      {state.pending && <p className="text-sm text-muted-foreground">Os dados são atualizados no PortaOne antes de gerar; pode levar alguns segundos.</p>}
      {state.error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
    </div>
  );
}
