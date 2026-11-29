import { timingSafeEqual } from "node:crypto";
import { runInBackground } from "@/lib/background";
import { buildSyncDeps } from "@/features/sync/deps";
import { runBilling } from "@/features/invoices/billing";
import { getInvoiceStorage } from "@/features/invoices/storage";
import { CRON_BILLING_BUDGET_MS, CRON_SYNC_BUDGET_MS } from "@/features/sync/config";
import { runSync } from "@/features/sync/run-sync";

export const maxDuration = 300;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(req: Request): Promise<Response> {
  if (!authorized(req)) return Response.json({ error: "não autorizado" }, { status: 401 });
  // Responde na hora (o cron-job.org espera pouco); o trabalho continua após a resposta:
  // 1) atualiza os dados; 2) gera as contas dos períodos que fecharam (idempotente, hora a hora).
  runInBackground(async () => {
    const deps = buildSyncDeps();
    try {
      await runSync(deps, { kind: "hourly", budgetMs: CRON_SYNC_BUDGET_MS });
    } catch (e) {
      console.error("[cron] sincronização falhou:", e instanceof Error ? e.message : e);
    }
    // A conta sincroniza o período inteiro por conta própria, então roda mesmo se a sincronização acima falhou.
    await runBilling({ ...deps, storage: getInvoiceStorage() }, { budgetMs: CRON_BILLING_BUDGET_MS });
  });
  return Response.json({ status: "iniciado" }, { status: 202 });
}

export const GET = handle;
export const POST = handle;
