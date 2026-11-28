ALTER TABLE "clients" ADD COLUMN "billing_type" text DEFAULT 'prepaid' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "min_balance" numeric(14, 2);
--> statement-breakpoint
-- FUNDEX e Rede Modelo são os únicos clientes pós-pagos de fato (uso ilimitado, acerto no fim do mês).
UPDATE "clients" SET "billing_type" = 'postpaid' WHERE lower("name") IN ('fundex', 'rede modelo');
