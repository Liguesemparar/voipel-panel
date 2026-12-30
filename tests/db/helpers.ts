import { afterAll, beforeAll, beforeEach } from "vitest";
import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { getDb, closeDb, type Db } from "@/db/client";

/** Banco de teste isolado (`voipel_test`): migra uma vez e zera as tabelas antes de cada teste. */
export function setupTestDb(): { db: Db } {
  const ref = { db: undefined as unknown as Db };
  beforeAll(async () => {
    ref.db = getDb(process.env.TEST_DATABASE_URL);
    await migrate(ref.db, { migrationsFolder: path.resolve(__dirname, "../../src/db/migrations") });
  });
  beforeEach(async () => {
    const res = await ref.db.execute(
      sql`select tablename from pg_tables where schemaname = 'public' and tablename not like '\\_\\_drizzle%'`,
    );
    const names = res.rows.map((r) => `"${(r as { tablename: string }).tablename}"`);
    if (names.length) await ref.db.execute(sql.raw(`truncate ${names.join(", ")} restart identity cascade`));
  });
  afterAll(async () => {
    await closeDb(process.env.TEST_DATABASE_URL);
  });
  return ref;
}
