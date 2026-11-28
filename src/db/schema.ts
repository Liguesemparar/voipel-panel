import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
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

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => clients.id, { onDelete: "cascade" }),
  periodStart: tstz("period_start").notNull(),
  periodEnd: tstz("period_end").notNull(),
  totals: jsonb("totals").notNull(),
  createdBy: text("created_by"),
  createdAt: tstz("created_at").defaultNow().notNull(),
});
