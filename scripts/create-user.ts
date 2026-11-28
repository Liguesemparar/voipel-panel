import { closeDb, getDb } from "../src/db/client";
import { getEnv } from "../src/env";
import { createUser } from "../src/features/auth/users";
import { createAuth } from "../src/lib/auth";

async function main() {
  const [email, password, ...nameParts] = process.argv.slice(2);
  if (!email || !password) {
    console.error("uso: npm run user:create -- <email> <senha> [nome]");
    process.exit(2);
  }
  const auth = createAuth(getDb(), getEnv().BETTER_AUTH_SECRET);
  const user = await createUser(auth, { email, password, name: nameParts.join(" ") || email });
  console.log(`Usuário criado: ${user.email}`);
  await closeDb();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
