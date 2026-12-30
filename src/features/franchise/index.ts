import { createHash } from "node:crypto";
import { getDb } from "@/db/client";
import { createJsonCacheFromEnv } from "@/lib/json-cache";
import { readDcConfig, type DcConfig } from "./config";
import { createCredentialHint } from "./credential-hint";
import { createDcClient } from "./dc-client";
import { createExternalFranchise, type ExternalFranchise, type FranchiseApiBody } from "./external";
import { createFranchiseService, type FranchiseResult, type FranchiseService } from "./service";
import { createSnapshotStore } from "./snapshots";

type Env = Record<string, string | undefined>;
type NotConfigured = { state: "not-configured"; missing: string[]; invalid: string[] };

export type FranchiseWidgetData = FranchiseResult | NotConfigured;
export type ExternalFranchiseData = NotConfigured | { state: "unavailable" } | { state: "ready"; body: FranchiseApiBody };

let service: FranchiseService | undefined;
let external: ExternalFranchise | undefined;

/** Impressão do login + senhas configurados (muda quando alguma senha muda); a senha em si nunca sai daqui. */
function credentialScope(cfg: DcConfig): string {
  const material = [cfg.baseUrl, cfg.login, cfg.password, cfg.alternativePassword ?? ""].join("\n");
  return createHash("sha256").update(material).digest("hex").slice(0, 12);
}

/** Um único serviço por processo (cache e sessão do portal reaproveitados): o widget e a API externa o compartilham. */
function getService(cfg: DcConfig, env: Env): FranchiseService {
  if (service) return service;
  // A senha do portal alterna entre duas: a que funcionou fica guardada (Redis, se houver) para não insistir na recusada.
  const passwords = [cfg.password, ...(cfg.alternativePassword ? [cfg.alternativePassword] : [])];
  const hint = createCredentialHint(createJsonCacheFromEnv(env), passwords);
  service = createFranchiseService({
    client: createDcClient({
      baseUrl: cfg.baseUrl,
      credentials: passwords.map((password) => ({ login: cfg.login, password })),
      preferred: hint.preferred,
      onActive: hint.onActive,
      timeoutMs: 8_000, // a home não pode ficar presa num portal lento
    }),
    accounts: cfg.accounts,
  });
  return service;
}

/**
 * Franquia de voz das linhas do portal DC para o widget da home. Recurso opcional: sem as variáveis
 * `PORTAONE_DC_*` devolve "not-configured" (nunca lança). O serviço (com cache e sessão reaproveitada) é criado uma vez por processo.
 */
export async function getFranchise(env: Env = process.env): Promise<FranchiseWidgetData> {
  const cfg = readDcConfig(env);
  if (!cfg.ok) return { state: "not-configured", missing: cfg.missing, invalid: cfg.invalid };
  return getService(cfg.config, env).get();
}

/**
 * Franquia para a API externa (`/api/v1/franchise`): cache compartilhado de 30 s (Redis, se configurado) → portal ao vivo
 * → última leitura salva no banco. Compartilha o serviço do widget, então o login no portal é um só.
 */
export async function getExternalFranchise(env: Env = process.env): Promise<ExternalFranchiseData> {
  const cfg = readDcConfig(env);
  if (!cfg.ok) return { state: "not-configured", missing: cfg.missing, invalid: cfg.invalid };
  const svc = getService(cfg.config, env);
  external ??= createExternalFranchise({
    accounts: cfg.config.accounts,
    live: (maxAgeMs) => svc.get({ maxAgeMs }),
    snapshots: createSnapshotStore(getDb()),
    cache: createJsonCacheFromEnv(env),
    credentialScope: credentialScope(cfg.config),
  });
  const body = await external.get();
  return body ? { state: "ready", body } : { state: "unavailable" };
}
