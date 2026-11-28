CREATE TABLE "report_settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"header_title" text DEFAULT '' NOT NULL,
	"header_text" text DEFAULT '' NOT NULL,
	"footer_text" text DEFAULT '' NOT NULL,
	"show_logo" boolean DEFAULT true NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
