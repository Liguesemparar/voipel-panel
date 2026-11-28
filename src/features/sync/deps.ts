import { getDb } from "@/db/client";
import { getEnv } from "@/env";
import { createPortaOneClient } from "@/lib/portaone/client";
import type { SyncDeps } from "./customer-sync";

/** Dependências reais (banco + PortaOne) a partir das variáveis de ambiente. */
export function buildSyncDeps(): SyncDeps {
  const env = getEnv();
  return {
    db: getDb(),
    po: createPortaOneClient({
      baseUrl: env.PORTAONE_BASE_URL,
      login: env.PORTAONE_LOGIN,
      token: env.PORTAONE_API_TOKEN,
    }),
  };
}
