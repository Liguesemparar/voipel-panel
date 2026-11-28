import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "../src/db/client";

async function main() {
  const db = getDb();
  await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "src/db/migrations") });
  await closeDb();
  console.log("Migrations aplicadas.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
