"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { EmailConfigError, EmailSendError } from "@/features/email";
import { EmailValidationError } from "@/features/email/engine";
import { buildDeliveryDeps } from "@/features/invoices/deps";
import {
  AlreadySentError,
  FileMissingError,
  ignoreInvoice,
  InvoiceNotFoundError,
  InvoiceNotPendingError,
  NoRecipientError,
  previewInvoiceEmail,
  SendInProgressError,
  sendInvoice,
  type InvoiceEmailPreview,
} from "@/features/invoices/delivery";
import { requireUser } from "@/lib/auth-server";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function message(e: unknown): string {
  if (e instanceof NoRecipientError) return "O cliente não tem e-mail cadastrado. Cadastre em “Editar cliente”.";
  if (e instanceof AlreadySentError) return "Esta conta já foi enviada.";
  if (e instanceof SendInProgressError) return "O envio desta conta já está em andamento. Aguarde um instante.";
  if (e instanceof FileMissingError) return "O PDF desta conta não foi encontrado no armazenamento. Use “Regerar” para criar de novo.";
  if (e instanceof InvoiceNotFoundError) return "Conta não encontrada.";
  if (e instanceof InvoiceNotPendingError) return "Esta conta já foi enviada e não pode ser ignorada.";
  if (e instanceof EmailConfigError) return `E-mail não configurado: ${e.message}`;
  if (e instanceof EmailValidationError) return e.message;
  if (e instanceof EmailSendError) return `O provedor de e-mail recusou o envio: ${e.message}`;
  throw e;
}

function refresh() {
  revalidatePath("/");
  revalidatePath("/invoices");
  revalidatePath("/clients/[id]/invoices", "page");
}

export async function previewInvoiceEmailAction(invoiceId: string): Promise<ActionResult<{ preview: InvoiceEmailPreview }>> {
  await requireUser();
  try {
    return { ok: true, preview: await previewInvoiceEmail(buildDeliveryDeps(), invoiceId) };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export async function sendInvoiceAction(invoiceId: string, resend = false): Promise<ActionResult<{ to: string; simulated: boolean }>> {
  const user = await requireUser();
  try {
    const msg = await sendInvoice(buildDeliveryDeps(), { invoiceId, userId: user.userId, resend });
    refresh();
    return { ok: true, to: (msg.actualTo as string[]).join(", "), simulated: (msg.providerId ?? "").startsWith("log-") };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export async function ignoreInvoiceAction(invoiceId: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await ignoreInvoice(getDb(), { invoiceId, userId: user.userId });
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}
