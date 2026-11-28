CREATE TABLE "access_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"name" text NOT NULL,
	"i_customer" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"first_synced_from" timestamp with time zone,
	CONSTRAINT "access_locations_i_customer_unique" UNIQUE("i_customer")
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"period_start_day" integer DEFAULT 1 NOT NULL,
	"due_offset_days" integer DEFAULT 7 NOT NULL,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "po_customers" (
	"i_customer" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"companyname" text,
	"balance" numeric(14, 6),
	"bill_status" text,
	"raw" jsonb,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"totals" jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"fetched" integer DEFAULT 0 NOT NULL,
	"upserted" integer DEFAULT 0 NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"i_customer" integer PRIMARY KEY NOT NULL,
	"synced_to" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "xdrs" (
	"i_xdr" bigint PRIMARY KEY NOT NULL,
	"i_customer" integer NOT NULL,
	"kind" text NOT NULL,
	"call_id" text,
	"connect_time" timestamp with time zone NOT NULL,
	"cli" text,
	"cld" text,
	"description" text,
	"destination" text,
	"account_id" text,
	"charged_amount" numeric(14, 6) NOT NULL,
	"charged_quantity" integer,
	"raw" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "access_locations" ADD CONSTRAINT "access_locations_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_locations" ADD CONSTRAINT "access_locations_i_customer_po_customers_i_customer_fk" FOREIGN KEY ("i_customer") REFERENCES "public"."po_customers"("i_customer") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "xdrs_customer_time_idx" ON "xdrs" USING btree ("i_customer","connect_time");