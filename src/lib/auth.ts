import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Db } from "@/db/client";
import * as schema from "@/db/schema";

/** Login só por e-mail/senha; usuários são criados por script (`npm run user:create`). */
export function createAuth(db: Db, secret: string, baseURL?: string) {
  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
    secret,
    baseURL,
    emailAndPassword: { enabled: true, disableSignUp: true },
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "common", input: false },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
