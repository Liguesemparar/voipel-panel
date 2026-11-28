"use server";

import { revalidatePath } from "next/cache";
import { buildSyncDeps } from "@/features/sync/deps";
import { SYNC_BUDGET_MS } from "@/features/sync/config";
import { runSync } from "@/features/sync/run-sync";
import { getDb } from "@/db/client";
import { historyCoverage } from "@/features/sync/history";
import { runInBackground } from "@/lib/background";
import { historyStart } from "@/lib/time";
import { requireUser } from "@/lib/auth-server";

export async function syncNowAction(): Promise<void> {
  await requireUser();
  runInBackground(() => runSync(buildSyncDeps(), { kind: "hourly", budgetMs: SYNC_BUDGET_MS }));
  revalidatePath("/sync");
}

/** Busca no PortaOne o histórico desde a segunda-feira da semana do dia 1º do mês anterior, só para os locais que ainda não o têm. */
export async function loadHistoryAction(): Promise<{ missing: number }> {
  await requireUser();
  const to = new Date();
  const from = historyStart(to);
  const { missing } = await historyCoverage(getDb(), from);
  if (missing > 0) {
    runInBackground(() => runSync(buildSyncDeps(), { kind: "backfill", window: { from, to }, onlyMissingHistory: true, budgetMs: SYNC_BUDGET_MS }));
  }
  revalidatePath("/");
  revalidatePath("/sync");
  return { missing };
}
