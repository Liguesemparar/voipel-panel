import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "../src/db/client";
import { isDbUnavailable } from "../src/db/unavailable";

/**
 * `--skip-if-unavailable` (usado pelo deploy): se o banco estiver INACESSÍVEL (quota estourada, conexão), avisa e sai
 * com sucesso para o app ir ao ar, já que as rotas que não dependem do banco precisam funcionar. Migration que falha
 * por erro de verdade continua derrubando o deploy. Se o deploy trazia migration nova, é preciso reimplantar depois.
 */
const skipIfUnavailable = process.argv.includes("--skip-if-unavailable");

async function main() {
  const db = getDb();
  await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "src/db/migrations") });
  await closeDb();
  console.log("Migrations aplicadas.");
}

main().catch((e) => {
  if (skipIfUnavailable && isDbUnavailable(e)) {
    console.warn("⚠ Banco inacessível: as migrations NÃO foram aplicadas e o deploy segue. Reimplante quando o banco voltar.");
    process.exit(0);
  }
  console.error(e);
  process.exit(1);
});
