import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "../src/db/client";

const db = getDb();
await migrate(db, { migrationsFolder: path.resolve(import.meta.dirname, "../src/db/migrations") });
await closeDb();
console.log("Migrations aplicadas.");
