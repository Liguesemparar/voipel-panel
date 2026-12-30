import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { accessLocations, clients, emailMessages, invoices, poCustomers } from "@/db/schema";
import {
  AlreadySentError,
  FileMissingError,
  ignoreInvoice,
  InvoiceNotFoundError,
  InvoiceNotPendingError,
  listPendingReview,
  NoRecipientError,
  previewInvoiceEmail,
  SendInProgressError,
  sendInvoice,
} from "@/features/invoices/delivery";
import { generateInvoice } from "@/features/invoices/service";
import { EmailSendError, type EmailSender, type OutgoingEmail } from "@/features/email/types";
import { saveReportSettings } from "@/features/settings/report-settings";
import { setupTestDb } from "../db/helpers";
import { fakePo, memoryStorage } from "./helpers";

const t = setupTestDb();
const NOW = new Date("2026-11-28T15:00:00Z");
const config = { from: "LigueSemParar <contas@liguesemparar.com.br>" };

async function seed(over: Partial<typeof clients.$inferInsert> = {}) {
  await t.db.insert(poCustomers).values({ iCustomer: 28518, name: "Pre - COMERCIO - Casa das Chaves" });
  const [c] = await t.db.insert(clients).values({ name: "Casa das Chaves", periodStartDay: 1, dueOffsetDays: 7, email: "conta@casa.com", ...over }).returning();
  await t.db.insert(accessLocations).values({ clientId: c.id, name: "Loja", iCustomer: 28518 });
  return c;
}

const mkSender = (over: Partial<EmailSender> = {}) => {
  const sent: OutgoingEmail[] = [];
  const sender: EmailSender = {
    async send(m) {
      sent.push(m);
      return { id: `prov_${sent.length}` };
    },
    ...over,
  };
  return { sender, sent };
};

async function newInvoice(clientId: string, mem = memoryStorage(), month = 10) {
  const inv = await generateInvoice({ db: t.db, po: fakePo().po, storage: mem.storage, now: () => NOW, sleep: async () => {}, busyRetries: 0 }, {
    clientId,
    year: 2026,
    month,
    trigger: "cron",
  });
  return { inv, mem };
}
const deps = (mem: ReturnType<typeof memoryStorage>, s = mkSender()) => ({ deps: { db: t.db, storage: mem.storage, sender: s.sender, config, now: () => NOW }, sent: s.sent });

describe("sendInvoice", () => {
  it("envia o PDF arquivado ao e-mail do cliente, marca como enviada e liga ao registro do e-mail (pós-pago leva o vencimento)", async () => {
    const c = await seed({ billingType: "postpaid" });
    const { inv, mem } = await newInvoice(c.id);
    expect(inv.sendStatus).toBe("pending"); // conta nova nunca sai sozinha
    const { deps: d, sent } = deps(mem);
    const msg = await sendInvoice(d, { invoiceId: inv.id, userId: "u1" });

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual(["conta@casa.com"]);
    expect(sent[0].subject).toBe("Conta de telefonia — Casa das Chaves — 01/10/2026 a 31/10/2026");
    expect(sent[0].attachments![0].filename).toBe("Conta - Casa das Chaves - 2026-10.pdf");
    expect(sent[0].attachments![0].content.equals(mem.files.get(inv.storageKey)!)).toBe(true);
    expect(sent[0].text).toContain("R$ 67,50");
    expect(sent[0].text).toContain("07/11/2026");

    const [row] = await t.db.select().from(invoices).where(eq(invoices.id, inv.id));
    expect(row).toMatchObject({ sendStatus: "sent", reviewedBy: "u1", emailMessageId: msg.id });
    expect(row.sentAt).toBeInstanceOf(Date);
    expect(row.reviewedAt).toBeInstanceOf(Date);
    expect(msg).toMatchObject({ template: "invoice", relatedType: "invoice", relatedId: inv.id, createdBy: "u1", status: "sent" });
  });

  it("usa a assinatura configurada em Configurações (título e linhas do cabeçalho)", async () => {
    const c = await seed();
    await saveReportSettings(t.db, { headerTitle: "Marca XYZ", headerText: "Contato 123", footerText: "", showLogo: true }, "u1");
    const { inv, mem } = await newInvoice(c.id);
    const { deps: d, sent } = deps(mem);
    await sendInvoice(d, { invoiceId: inv.id, userId: "u1" });
    expect(sent[0].text).toContain("Marca XYZ");
    expect(sent[0].text).toContain("Contato 123");
  });

  it("cliente sem e-mail → NoRecipientError, nada enviado e a conta continua pendente", async () => {
    const c = await seed({ email: null });
    const { inv, mem } = await newInvoice(c.id);
    const { deps: d, sent } = deps(mem);
    await expect(sendInvoice(d, { invoiceId: inv.id, userId: "u1" })).rejects.toBeInstanceOf(NoRecipientError);
    expect(sent).toHaveLength(0);
    expect((await t.db.select().from(invoices))[0].sendStatus).toBe("pending");
    expect(await t.db.select().from(emailMessages)).toHaveLength(0);
  });

  it("já enviada: recusa, a menos que seja pedido o reenvio (que manda de novo e registra outro e-mail)", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    const { deps: d, sent } = deps(mem);
    await sendInvoice(d, { invoiceId: inv.id, userId: "u1" });
    await expect(sendInvoice(d, { invoiceId: inv.id, userId: "u1" })).rejects.toBeInstanceOf(AlreadySentError);
    expect(sent).toHaveLength(1);
    const again = await sendInvoice(d, { invoiceId: inv.id, userId: "u2", resend: true });
    expect(sent).toHaveLength(2);
    expect((await t.db.select().from(emailMessages))).toHaveLength(2);
    expect((await t.db.select().from(invoices))[0]).toMatchObject({ sendStatus: "sent", emailMessageId: again.id, reviewedBy: "u2" });
  });

  it("falha do provedor: a conta volta a 'pendente' (dá para tentar de novo) e o erro é relançado", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    const bad = mkSender({
      async send() {
        throw new EmailSendError("domínio não verificado", { statusCode: 422, retryable: false });
      },
    });
    const { deps: d } = deps(mem, bad);
    await expect(sendInvoice(d, { invoiceId: inv.id, userId: "u1" })).rejects.toBeInstanceOf(EmailSendError);
    const [row] = await t.db.select().from(invoices);
    expect(row.sendStatus).toBe("pending");
    expect(row.sendClaimedAt).toBeNull();
    expect((await t.db.select().from(emailMessages))[0].status).toBe("failed");
    // e agora funciona
    const ok = deps(mem);
    await sendInvoice(ok.deps, { invoiceId: inv.id, userId: "u1" });
    expect((await t.db.select().from(invoices))[0].sendStatus).toBe("sent");
  });

  it("clique duplo: dois envios simultâneos resultam em UM e-mail", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = mkSender({
      async send(m) {
        await gate;
        slow.sent.push(m);
        return { id: "p1" };
      },
    });
    const { deps: d } = deps(mem, slow);
    const first = sendInvoice(d, { invoiceId: inv.id, userId: "u1" });
    await new Promise((r) => setTimeout(r, 150));
    await expect(sendInvoice(d, { invoiceId: inv.id, userId: "u2" })).rejects.toBeInstanceOf(SendInProgressError);
    release();
    await first;
    expect(slow.sent).toHaveLength(1);
  });

  it("reserva antiga (função que morreu no meio) pode ser retomada; reserva recente não", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    const { deps: d, sent } = deps(mem);
    await t.db.update(invoices).set({ sendStatus: "sending", sendClaimedAt: new Date(NOW.getTime() - 60_000) }).where(eq(invoices.id, inv.id));
    await expect(sendInvoice(d, { invoiceId: inv.id, userId: "u1" })).rejects.toBeInstanceOf(SendInProgressError);
    await t.db.update(invoices).set({ sendClaimedAt: new Date(NOW.getTime() - 11 * 60_000) }).where(eq(invoices.id, inv.id));
    await sendInvoice(d, { invoiceId: inv.id, userId: "u1" });
    expect(sent).toHaveLength(1);
  });

  it("PDF sumiu do armazenamento → FileMissingError sem mexer no estado", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    mem.files.clear();
    const { deps: d, sent } = deps(mem);
    await expect(sendInvoice(d, { invoiceId: inv.id, userId: "u1" })).rejects.toBeInstanceOf(FileMissingError);
    expect(sent).toHaveLength(0);
    expect((await t.db.select().from(invoices))[0].sendStatus).toBe("pending");
  });

  it("conta inexistente → InvoiceNotFoundError", async () => {
    const { deps: d } = deps(memoryStorage());
    await expect(sendInvoice(d, { invoiceId: "00000000-0000-0000-0000-000000000000", userId: "u1" })).rejects.toBeInstanceOf(InvoiceNotFoundError);
  });
});

describe("ignoreInvoice", () => {
  it("pendente → ignorada, com quem decidiu e quando; uma ignorada ainda pode ser enviada depois", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    await ignoreInvoice(t.db, { invoiceId: inv.id, userId: "u1", now: NOW });
    expect((await t.db.select().from(invoices))[0]).toMatchObject({ sendStatus: "ignored", reviewedBy: "u1" });
    expect((await listPendingReview(t.db)).map((r) => r.id)).toEqual([]);
    const { deps: d, sent } = deps(mem);
    await sendInvoice(d, { invoiceId: inv.id, userId: "u2" });
    expect(sent).toHaveLength(1);
    expect((await t.db.select().from(invoices))[0].sendStatus).toBe("sent");
  });

  it("não ignora o que já foi enviado", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    await sendInvoice(deps(mem).deps, { invoiceId: inv.id, userId: "u1" });
    await expect(ignoreInvoice(t.db, { invoiceId: inv.id, userId: "u1" })).rejects.toBeInstanceOf(InvoiceNotPendingError);
  });
});

describe("previewInvoiceEmail", () => {
  it("mostra destinatário, assunto e texto sem enviar nada", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    const { deps: d, sent } = deps(mem);
    const p = await previewInvoiceEmail(d, inv.id);
    expect(p).toMatchObject({ to: "conta@casa.com", status: "pending", redirectTo: null, filename: "Conta - Casa das Chaves - 2026-10.pdf" });
    expect(p.subject).toContain("Casa das Chaves");
    expect(p.text).toContain("R$ 67,50");
    expect(sent).toHaveLength(0);
  });

  it("informa o destinatário de teste quando o modo de teste está ligado", async () => {
    const c = await seed();
    const { inv, mem } = await newInvoice(c.id);
    const d = { db: t.db, storage: mem.storage, sender: mkSender().sender, config: { ...config, redirectTo: "qa@meu.com" }, now: () => NOW };
    expect((await previewInvoiceEmail(d, inv.id)).redirectTo).toBe("qa@meu.com");
  });

  it("cliente sem e-mail: prévia devolve to=null (a tela avisa)", async () => {
    const c = await seed({ email: null });
    const { inv, mem } = await newInvoice(c.id);
    expect((await previewInvoiceEmail(deps(mem).deps, inv.id)).to).toBeNull();
  });
});

describe("listPendingReview", () => {
  it("só as pendentes, da mais nova para a mais antiga, com dados do cliente", async () => {
    const c = await seed();
    const mem = memoryStorage();
    const a = (await newInvoice(c.id, mem, 9)).inv;
    const b = (await newInvoice(c.id, mem, 10)).inv;
    await ignoreInvoice(t.db, { invoiceId: a.id, userId: "u1" });
    const rows = await listPendingReview(t.db);
    expect(rows.map((r) => r.id)).toEqual([b.id]);
    expect(rows[0]).toMatchObject({ clientName: "Casa das Chaves", clientEmail: "conta@casa.com" });
  });
});
