import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema> & { $client: Pool };

const pools = new Map<string, Db>();

/** Uma conexão (pool) por URL; sem argumento usa `DATABASE_URL`. */
export function getDb(url: string | undefined = process.env.DATABASE_URL): Db {
  if (!url) throw new Error("DATABASE_URL não configurada");
  let db = pools.get(url);
  if (!db) {
    db = drizzle(new Pool({ connectionString: url, max: 5 }), { schema });
    pools.set(url, db);
  }
  return db;
}

export async function closeDb(url: string | undefined = process.env.DATABASE_URL): Promise<void> {
  if (!url) return;
  const db = pools.get(url);
  if (db) {
    pools.delete(url);
    await db.$client.end();
  }
}
