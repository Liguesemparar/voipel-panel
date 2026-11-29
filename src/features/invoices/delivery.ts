import { and, desc, eq, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { clients, invoices } from "@/db/schema";
import { sendEmail, type EmailMessage } from "@/features/email/engine";
import type { EmailConfig, EmailSender } from "@/features/email/types";
import { invoiceEmail } from "@/features/email/templates/invoice";
import { getReportSettings, toBranding } from "@/features/settings/report-settings";
import { invoiceFilename, invoicePeriodLabel } from "./format";
import type { InvoiceStorage } from "./storage";

export class InvoiceNotFoundError extends Error {
  constructor() {
    super("Conta não encontrada");
    this.name = "InvoiceNotFoundError";
  }
}
export class NoRecipientError extends Error {
  constructor() {
    super("O cliente não tem e-mail cadastrado");
    this.name = "NoRecipientError";
  }
}
export class AlreadySentError extends Error {
  constructor() {
    super("Esta conta já foi enviada");
    this.name = "AlreadySentError";
  }
}
export class SendInProgressError extends Error {
  constructor() {
    super("O envio desta conta já está em andamento");
    this.name = "SendInProgressError";
  }
}
export class FileMissingError extends Error {
  constructor() {
    super("O arquivo PDF desta conta não foi encontrado no armazenamento");
    this.name = "FileMissingError";
  }
}
export class InvoiceNotPendingError extends Error {
  constructor() {
    super("Esta conta já foi enviada e não pode ser ignorada");
    this.name = "InvoiceNotPendingError";
  }
}

export type DeliveryDeps = { db: Db; storage: InvoiceStorage; sender: EmailSender; config: EmailConfig; now?: () => Date };

/** Reserva de envio: se a função morrer no meio, depois disto outra pessoa pode retomar. */
const CLAIM_TTL_MS = 10 * 60 * 1000;

async function load(db: Db, invoiceId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) throw new InvoiceNotFoundError();
  const [row] = await db
    .select({ inv: invoices, clientName: clients.name, clientEmail: clients.email })
    .from(invoices)
    .innerJoin(clients, eq(clients.id, invoices.clientId))
    .where(eq(invoices.id, invoiceId));
  if (!row) throw new InvoiceNotFoundError();
  return row;
}

async function buildMessage(deps: DeliveryDeps, row: Awaited<ReturnType<typeof load>>) {
  const branding = toBranding(await getReportSettings(deps.db));
  const filename = invoiceFilename(row.clientName, row.inv.periodStart, row.inv.revision);
  const mail = invoiceEmail({
    clientName: row.clientName,
    periodLabel: invoicePeriodLabel(row.inv.periodStart, row.inv.periodEnd),
    dueDate: row.inv.dueDate,
    total: (row.inv.totals as { total: string }).total,
    revision: row.inv.revision,
    brandTitle: branding.title,
    signatureLines: branding.headerLines,
    filename,
  });
  return { ...mail, filename };
}

export type InvoiceEmailPreview = {
  to: string | null;
  /** Se o modo de teste está ligado, o e-mail vai para este endereço em vez do cliente. */
  redirectTo: string | null;
  subject: string;
  text: string;
  filename: string;
  status: string;
};

/** O que seria enviado, sem enviar nada (tela de revisão). */
export async function previewInvoiceEmail(deps: DeliveryDeps, invoiceId: string): Promise<InvoiceEmailPreview> {
  const row = await load(deps.db, invoiceId);
  const m = await buildMessage(deps, row);
  return { to: row.clientEmail, redirectTo: deps.config.redirectTo ?? null, subject: m.subject, text: m.text, filename: m.filename, status: row.inv.sendStatus };
}

/**
 * Envia a conta (PDF anexado) ao e-mail do cliente. Só acontece quando alguém pede: nenhuma conta é enviada sozinha.
 * O envio é reservado antes de sair (clique duplo não duplica) e, se falhar, a conta volta ao estado anterior.
 */
export async function sendInvoice(deps: DeliveryDeps, opts: { invoiceId: string; userId: string; resend?: boolean }): Promise<EmailMessage> {
  const { db } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const row = await load(db, opts.invoiceId);
  const prev = row.inv.sendStatus;

  if (prev === "sent" && !opts.resend) throw new AlreadySentError();
  const claimStale = row.inv.sendClaimedAt && now.getTime() - row.inv.sendClaimedAt.getTime() > CLAIM_TTL_MS;
  if (prev === "sending" && !claimStale) throw new SendInProgressError();
  if (!row.clientEmail) throw new NoRecipientError();

  const pdf = await deps.storage.get(row.inv.storageKey);
  if (!pdf) throw new FileMissingError();

  const claimed = await db
    .update(invoices)
    .set({ sendStatus: "sending", sendClaimedAt: now })
    .where(
      and(
        eq(invoices.id, row.inv.id),
        eq(invoices.sendStatus, prev),
        prev === "sending" ? lt(invoices.sendClaimedAt, new Date(now.getTime() - CLAIM_TTL_MS)) : undefined,
      ),
    )
    .returning({ id: invoices.id });
  if (claimed.length === 0) throw new SendInProgressError(); // outra pessoa reservou primeiro

  try {
    const m = await buildMessage(deps, row);
    const msg = await sendEmail(deps, {
      to: row.clientEmail,
      subject: m.subject,
      html: m.html,
      text: m.text,
      template: "invoice",
      attachments: [{ filename: m.filename, content: pdf, contentType: "application/pdf" }],
      related: { type: "invoice", id: row.inv.id },
      createdBy: opts.userId,
    });
    await db
      .update(invoices)
      .set({ sendStatus: "sent", sendClaimedAt: null, sentAt: now, reviewedAt: now, reviewedBy: opts.userId, emailMessageId: msg.id })
      .where(eq(invoices.id, row.inv.id));
    return msg;
  } catch (e) {
    await db
      .update(invoices)
      .set({ sendStatus: prev === "sending" ? "pending" : prev, sendClaimedAt: null })
      .where(eq(invoices.id, row.inv.id));
    throw e;
  }
}

/** "Ignorar envio": a conta sai da fila de revisão (e pode ser enviada depois, se mudarem de ideia). */
export async function ignoreInvoice(db: Db, opts: { invoiceId: string; userId: string; now?: Date }): Promise<void> {
  const row = await load(db, opts.invoiceId);
  if (row.inv.sendStatus !== "pending" && row.inv.sendStatus !== "ignored") throw new InvoiceNotPendingError();
  await db
    .update(invoices)
    .set({ sendStatus: "ignored", reviewedAt: opts.now ?? new Date(), reviewedBy: opts.userId })
    .where(eq(invoices.id, row.inv.id));
}

export type PendingReviewRow = typeof invoices.$inferSelect & { clientName: string; clientEmail: string | null; billingType: string };

/** Contas aguardando revisão (home), da mais nova para a mais antiga. */
export async function listPendingReview(db: Db): Promise<PendingReviewRow[]> {
  const rows = await db
    .select({ inv: invoices, clientName: clients.name, clientEmail: clients.email, billingType: clients.billingType })
    .from(invoices)
    .innerJoin(clients, eq(clients.id, invoices.clientId))
    .where(eq(invoices.sendStatus, "pending"))
    .orderBy(desc(invoices.generatedAt));
  return rows.map((r) => ({ ...r.inv, clientName: r.clientName, clientEmail: r.clientEmail, billingType: r.billingType }));
}
