import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORTAONE_BASE_URL: z
    .string()
    .url()
    .transform((v) => v.replace(/\/+$/, "")),
  PORTAONE_LOGIN: z.string().min(1),
  PORTAONE_API_TOKEN: z.string().min(1),
  CRON_SECRET: z.string().min(8),
  BETTER_AUTH_SECRET: z.string().min(16),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const names = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Variáveis de ambiente inválidas ou ausentes: ${names}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Acesso preguiçoso: só valida quando alguém realmente lê a configuração. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
