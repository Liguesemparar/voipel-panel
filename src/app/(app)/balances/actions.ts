"use server";

import { revalidatePath } from "next/cache";
import { buildSyncDeps } from "@/features/sync/deps";
import { syncPoCustomers } from "@/features/sync/customer-sync";
import { requireUser } from "@/lib/auth-server";

/** Atualiza na hora os saldos (uma chamada ao PortaOne), sem esperar a sincronização horária. */
export async function refreshBalancesAction(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  await requireUser();
  try {
    const count = await syncPoCustomers(buildSyncDeps());
    revalidatePath("/");
    revalidatePath("/balances");
    return { ok: true, count };
  } catch {
    return { ok: false, error: "Não foi possível consultar o PortaOne agora. Tente novamente em instantes." };
  }
}
