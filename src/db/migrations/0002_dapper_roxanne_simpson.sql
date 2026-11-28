ALTER TABLE "user" ADD COLUMN "role" text DEFAULT 'common' NOT NULL;
--> statement-breakpoint
-- Usuários que já existiam antes dos papéis continuam podendo gerenciar usuários.
UPDATE "user" SET "role" = 'admin';
