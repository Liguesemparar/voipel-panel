import { readDcConfig } from "./config";
import { createDcClient } from "./dc-client";
import { createFranchiseService, type FranchiseResult, type FranchiseService } from "./service";

export type FranchiseWidgetData = FranchiseResult | { state: "not-configured"; missing: string[]; invalid: string[] };

let service: FranchiseService | undefined;

/**
 * Franquia de voz das linhas do portal DC para o widget da home. Recurso opcional: sem as variáveis
 * `PORTAONE_DC_*` devolve "not-configured" (nunca lança). O serviço (com cache e sessão reaproveitada) é criado uma vez por processo.
 */
export async function getFranchise(env: Record<string, string | undefined> = process.env): Promise<FranchiseWidgetData> {
  const cfg = readDcConfig(env);
  if (!cfg.ok) return { state: "not-configured", missing: cfg.missing, invalid: cfg.invalid };
  service ??= createFranchiseService({
    client: createDcClient({
      baseUrl: cfg.config.baseUrl,
      credentials: { login: cfg.config.login, password: cfg.config.password },
      timeoutMs: 8_000, // a home não pode ficar presa num portal lento
    }),
    accounts: cfg.config.accounts,
  });
  return service.get();
}
