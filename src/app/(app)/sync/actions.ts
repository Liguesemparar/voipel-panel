"use server";

import { revalidatePath } from "next/cache";
import { buildSyncDeps } from "@/features/sync/deps";
import { SYNC_BUDGET_MS } from "@/features/sync/config";
import { runSync } from "@/features/sync/run-sync";
import { runInBackground } from "@/lib/background";
import { requireUser } from "@/lib/auth-server";

export async function syncNowAction(): Promise<void> {
  await requireUser();
  runInBackground(() => runSync(buildSyncDeps(), { kind: "hourly", budgetMs: SYNC_BUDGET_MS }));
  revalidatePath("/sync");
}
