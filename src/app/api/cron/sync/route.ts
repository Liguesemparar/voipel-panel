import { timingSafeEqual } from "node:crypto";
import { runInBackground } from "@/lib/background";
import { buildSyncDeps } from "@/features/sync/deps";
import { SYNC_BUDGET_MS } from "@/features/sync/config";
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
  // Responde na hora (o cron-job.org espera pouco); o trabalho continua após a resposta.
  runInBackground(() => runSync(buildSyncDeps(), { kind: "hourly", budgetMs: SYNC_BUDGET_MS }));
  return Response.json({ status: "iniciado" }, { status: 202 });
}

export const GET = handle;
export const POST = handle;
