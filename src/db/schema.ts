import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 14, scale: 6 });
const tstz = (name: string) => timestamp(name, { withTimezone: true });

/** Espelho dos customers do PortaOne (`Customer/get_customer_list`). */
export const poCustomers = pgTable("po_customers", {
  iCustomer: integer("i_customer").primaryKey(),
  name: text("name").notNull(),
  companyname: text("companyname"),
  balance: money("balance"),
  billStatus: text("bill_status"),
  raw: jsonb("raw"),
  syncedAt: tstz("synced_at").defaultNow().notNull(),
});

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  periodStartDay: integer("period_start_day").notNull().default(1),
  dueOffsetDays: integer("due_offset_days").notNull().default(7),
  notes: text("notes"),
  /** E-mail para onde a conta mensal será enviada (próxima etapa). Opcional. */
  email: text("email"),
  /** "prepaid" | "postpaid". Pós-pago = uso ilimitado com acerto no fim do mês (créditos são só saldo operacional). */
  billingType: text("billing_type").notNull().default("prepaid"),
  /** Saldo mínimo (R$) por local; abaixo disso o dashboard alerta. Opcional. */
  minBalance: numeric("min_balance", { precision: 14, scale: 2 }),
  active: boolean("active").notNull().default(true),
  createdAt: tstz("created_at").defaultNow().notNull(),
});

export const accessLocations = pgTable("access_locations", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => clients.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  iCustomer: integer("i_customer")
    .notNull()
    .unique()
    .references(() => poCustomers.iCustomer),
  sortOrder: integer("sort_order").notNull().default(0),
  firstSyncedFrom: tstz("first_synced_from"),
});

export const xdrs = pgTable(
  "xdrs",
  {
    iXdr: bigint("i_xdr", { mode: "number" }).primaryKey(),
    iCustomer: integer("i_customer").notNull(),
    kind: text("kind").notNull(),
    callId: text("call_id"),
    connectTime: tstz("connect_time").notNull(),
    cli: text("cli"),
    cld: text("cld"),
    description: text("description"),
    destination: text("destination"),
    accountId: text("account_id"),
    chargedAmount: money("charged_amount").notNull(),
    chargedQuantity: integer("charged_quantity"),
    raw: jsonb("raw").notNull(),
  },
  (t) => [index("xdrs_customer_time_idx").on(t.iCustomer, t.connectTime)],
);

export const syncState = pgTable("sync_state", {
  iCustomer: integer("i_customer").primaryKey(),
  syncedTo: tstz("synced_to").notNull(),
});

export const syncRuns = pgTable("sync_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(),
  startedAt: tstz("started_at").defaultNow().notNull(),
  finishedAt: tstz("finished_at"),
  status: text("status").notNull().default("running"),
  fetched: integer("fetched").notNull().default(0),
  upserted: integer("upserted").notNull().default(0),
  errors: jsonb("errors").notNull().default([]),
});

/** Registro (auditoria) de cada e-mail enviado pelo motor de e-mail — qualquer finalidade, não só contas. */
export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Identifica o tipo de mensagem (ex.: 'invoice'). */
    template: text("template").notNull(),
    /** Destinatários pedidos (antes de qualquer redirecionamento de teste). */
    toAddresses: jsonb("to_addresses").notNull(),
    /** Destinatários reais usados no envio. */
    actualTo: jsonb("actual_to").notNull(),
    redirected: boolean("redirected").notNull().default(false),
    subject: text("subject").notNull(),
    bodyText: text("body_text").notNull(),
    attachmentNames: jsonb("attachment_names").notNull().default([]),
    /** 'sending' | 'sent' | 'failed' */
    status: text("status").notNull().default("sending"),
    providerId: text("provider_id"),
    error: text("error"),
    /** Referência genérica à entidade de origem (ex.: relatedType='invoice', relatedId=<id>). */
    relatedType: text("related_type"),
    relatedId: text("related_id"),
    createdBy: text("created_by"),
    createdAt: tstz("created_at").defaultNow().notNull(),
    sentAt: tstz("sent_at"),
  },
  (t) => [index("email_messages_related_idx").on(t.relatedType, t.relatedId)],
);

/** Conta de telefonia mensal (PDF arquivado) de um cliente para um período fechado. Versões: regerar cria `revision + 1`. */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    periodStart: tstz("period_start").notNull(),
    /** Exclusivo (00:00 BRT do dia seguinte ao último dia). */
    periodEnd: tstz("period_end").notNull(),
    /** Vencimento, 'YYYY-MM-DD' (data em Brasília). NULL em conta de cliente pré-pago: os créditos já foram pagos. */
    dueDate: date("due_date", { mode: "string" }),
    revision: integer("revision").notNull().default(1),
    /** 'cron' (automática) | 'manual'. */
    trigger: text("trigger").notNull(),
    /** Totais no momento da geração (snapshot): calls, adjustments, total, credits. */
    totals: jsonb("totals").notNull(),
    storageKey: text("storage_key").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    generatedBy: text("generated_by"),
    generatedAt: tstz("generated_at").defaultNow().notNull(),
    /**
     * Envio ao cliente (sempre manual, depois de revisão): 'pending' (aguardando revisão) | 'sending' |
     * 'sent' | 'ignored' (alguém decidiu não enviar).
     */
    sendStatus: text("send_status").notNull().default("pending"),
    /** Quando um envio foi "reservado" (protege contra clique duplo; reservas antigas expiram). */
    sendClaimedAt: tstz("send_claimed_at"),
    reviewedAt: tstz("reviewed_at"),
    reviewedBy: text("reviewed_by"),
    sentAt: tstz("sent_at"),
    emailMessageId: uuid("email_message_id").references(() => emailMessages.id, { onDelete: "set null" }),
  },
  (t) => [unique("invoices_client_period_revision").on(t.clientId, t.periodStart, t.revision), index("invoices_generated_idx").on(t.generatedAt)],
);

/* ---- Autenticação (Better Auth): nomes de export `user/session/account/verification` são exigidos pelo adapter ---- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /** "admin" | "common" — só admin gerencia usuários. */
  role: text("role").notNull().default("common"),
  createdAt: tstz("created_at").defaultNow().notNull(),
  updatedAt: tstz("updated_at").defaultNow().notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: tstz("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: tstz("created_at").defaultNow().notNull(),
  updatedAt: tstz("updated_at").defaultNow().notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: tstz("access_token_expires_at"),
  refreshTokenExpiresAt: tstz("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: tstz("created_at").defaultNow().notNull(),
  updatedAt: tstz("updated_at").defaultNow().notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: tstz("expires_at").notNull(),
  createdAt: tstz("created_at").defaultNow().notNull(),
  updatedAt: tstz("updated_at").defaultNow().notNull(),
});

/** Configuração única (linha 'default') do cabeçalho e rodapé dos relatórios em PDF. */
export const reportSettings = pgTable("report_settings", {
  id: text("id").primaryKey().default("default"),
  headerTitle: text("header_title").notNull().default(""),
  /** Uma linha por linha de texto. */
  headerText: text("header_text").notNull().default(""),
  footerText: text("footer_text").notNull().default(""),
  showLogo: boolean("show_logo").notNull().default(true),
  updatedBy: text("updated_by"),
  updatedAt: tstz("updated_at").defaultNow().notNull(),
});

/** Tokens da API externa (`/api/v1/*`). Só o hash é guardado; o texto completo aparece uma única vez, na criação. */
export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** Primeiros caracteres do token, só para identificá-lo na listagem. */
  prefix: text("prefix").notNull(),
  /** sha-256 (hex) do token. */
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: text("created_by"),
  createdAt: tstz("created_at").defaultNow().notNull(),
  lastUsedAt: tstz("last_used_at"),
  revokedAt: tstz("revoked_at"),
});

/** Última leitura boa da franquia de cada linha do portal DC: fallback da API externa quando o portal não responde. */
export const franchiseSnapshots = pgTable("franchise_snapshots", {
  account: text("account").primaryKey(),
  /** `FranchiseUsage` em JSON (datas em ISO). */
  payload: jsonb("payload").notNull(),
  fetchedAt: tstz("fetched_at").notNull(),
});
