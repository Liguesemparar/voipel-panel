"use client";

import { useEffect, useState, useTransition, type ComponentProps } from "react";
import { AlertTriangle, EyeOff, Loader2, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { FormDialog, useFormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type { InvoiceEmailPreview } from "@/features/invoices/delivery";
import { ignoreInvoiceAction, previewInvoiceEmailAction, sendInvoiceAction } from "./delivery-actions";

type Status = "pending" | "sending" | "sent" | "ignored";

export type ReviewInvoiceProps = {
  invoiceId: string;
  clientName: string;
  periodLabel: string;
  status: Status;
  /** Variante do botão que abre o diálogo; por padrão destaca "Revisar" (pendente) e deixa os demais discretos. */
  triggerVariant?: ComponentProps<typeof Button>["variant"];
};

const LABEL: Record<Status, string> = { pending: "Revisar", sending: "Enviando…", ignored: "Enviar…", sent: "Reenviar…" };

/** Revisão da conta antes do envio: PDF ao lado do e-mail. Só sai e-mail quando alguém clica em "Enviar". */
export function ReviewInvoiceDialog(p: ReviewInvoiceProps) {
  return (
    <FormDialog
      className="sm:max-w-6xl"
      title={`Revisar conta — ${p.clientName}`}
      description={`Período ${p.periodLabel}. Confira o PDF e o e-mail; nada é enviado até você clicar em “Enviar”.`}
      trigger={
        <Button size="sm" variant={p.triggerVariant ?? (p.status === "pending" ? "default" : "outline")} disabled={p.status === "sending"}>
          <Mail /> {LABEL[p.status]}
        </Button>
      }
    >
      <ReviewBody {...p} />
    </FormDialog>
  );
}

function ReviewBody({ invoiceId, status }: ReviewInvoiceProps) {
  const dialog = useFormDialog();
  const [preview, setPreview] = useState<InvoiceEmailPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    previewInvoiceEmailAction(invoiceId).then((r) => {
      if (!alive) return;
      if (r.ok) setPreview(r.preview);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [invoiceId]);

  const resend = status === "sent";

  function send() {
    start(async () => {
      const r = await sendInvoiceAction(invoiceId, resend);
      if (r.ok) {
        toast.success(r.simulated ? `Envio SIMULADO para ${r.to} (nenhum e-mail saiu de verdade).` : `E-mail enviado para ${r.to}.`);
        dialog?.close();
      } else setError(r.error);
    });
  }

  function ignore() {
    start(async () => {
      const r = await ignoreInvoiceAction(invoiceId);
      if (r.ok) {
        toast.success("Envio ignorado. A conta continua disponível na aba Contas do cliente.");
        dialog?.close();
      } else setError(r.error);
    });
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <iframe title="PDF da conta" src={`/api/invoices/${invoiceId}/pdf?inline=1`} className="h-[62vh] w-full rounded-lg border bg-muted/30" />
        <div className="space-y-3 text-sm">
          {!preview && !error && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Carregando o e-mail…
            </p>
          )}
          {preview?.redirectTo && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <b>Modo de teste:</b> o e-mail vai para {preview.redirectTo}, não para o cliente.
              </span>
            </p>
          )}
          {preview && (
            <>
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Para</p>
                {preview.to ? (
                  <p className="font-medium">{preview.to}</p>
                ) : (
                  <p className="text-destructive">Cliente sem e-mail cadastrado — cadastre em “Editar cliente” para poder enviar.</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Assunto</p>
                <p>{preview.subject}</p>
              </div>
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Mensagem (anexo: {preview.filename})</p>
                <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/30 p-3 font-sans text-[13px] leading-relaxed whitespace-pre-wrap">{preview.text}</pre>
              </div>
            </>
          )}
          {resend && <p className="rounded-lg bg-muted px-3 py-2 text-muted-foreground">Esta conta já foi enviada. Enviar de novo manda outro e-mail ao cliente.</p>}
          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-destructive">
              {error}
            </p>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" className="h-9" onClick={() => dialog?.close()}>
          Fechar
        </Button>
        {status === "pending" && (
          <Button type="button" variant="outline" size="lg" className="h-9" onClick={ignore} disabled={pending}>
            <EyeOff /> Ignorar envio
          </Button>
        )}
        <Button type="button" size="lg" className="h-9 px-4" onClick={send} disabled={pending || !preview?.to}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />}
          {resend ? "Reenviar e-mail" : "Enviar e-mail"}
        </Button>
      </DialogFooter>
    </div>
  );
}
