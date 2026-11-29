CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"due_date" date NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"trigger" text NOT NULL,
	"totals" jsonb NOT NULL,
	"storage_key" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"generated_by" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_client_period_revision" UNIQUE("client_id","period_start","revision")
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoices_generated_idx" ON "invoices" USING btree ("generated_at");