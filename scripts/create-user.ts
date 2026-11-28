import { closeDb, getDb } from "../src/db/client";
import { getEnv } from "../src/env";
import { createUser } from "../src/features/auth/users";
import { createAuth } from "../src/lib/auth";

async function main() {
  const args = process.argv.slice(2);
  const roleIdx = args.indexOf("--role");
  const role = roleIdx >= 0 ? args.splice(roleIdx, 2)[1] : "admin"; // pelo terminal, o padrão é admin
  const [email, password, ...nameParts] = args;
  if (!email || !password || (role !== "admin" && role !== "common")) {
    console.error('uso: npm run user:create -- <email> <senha> [nome] [--role admin|common]');
    process.exit(2);
  }
  const auth = createAuth(getDb(), getEnv().BETTER_AUTH_SECRET);
  const user = await createUser(auth, { email, password, name: nameParts.join(" ") || email, role });
  console.log(`Usuário criado: ${user.email} (${role})`);
  await closeDb();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
