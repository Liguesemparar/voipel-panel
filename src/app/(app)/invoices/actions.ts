"use server";

import { revalidatePath } from "next/cache";
import { ClientNotFoundError, InvoiceExistsError, NoLocationsError, PeriodOpenError, SyncBusyError, SyncFailedError } from "@/features/invoices/errors";
import { generateInvoice } from "@/features/invoices/service";
import { getInvoiceStorage } from "@/features/invoices/storage";
import { buildSyncDeps } from "@/features/sync/deps";
import { requireUser } from "@/lib/auth-server";

export type GenerateInvoiceResult = { ok: true; revision: number } | { ok: false; error: string };

const MESSAGES: [new (...a: never[]) => Error, string][] = [
  [SyncFailedError, "Não foi possível atualizar os dados no PortaOne. Nenhuma conta foi gerada; tente novamente em instantes."],
  [SyncBusyError, "Outra sincronização está em andamento. Tente novamente em instantes."],
  [PeriodOpenError, "Esse período ainda não fechou: a conta só pode ser gerada depois do fim do período."],
  [InvoiceExistsError, "Já existe conta para este período. Use “Regerar” para criar uma nova versão."],
  [NoLocationsError, "O cliente não tem locais vinculados."],
  [ClientNotFoundError, "Cliente não encontrado."],
];

/** Gera a conta de um período fechado (ou uma nova versão, com `regenerate`). Pode levar até ~1 minuto. */
export async function generateInvoiceAction(clientId: string, year: number, month: number, regenerate: boolean): Promise<GenerateInvoiceResult> {
  const user = await requireUser();
  try {
    const inv = await generateInvoice({ ...buildSyncDeps(), storage: getInvoiceStorage() }, { clientId, year, month, trigger: "manual", userId: user.userId, regenerate });
    revalidatePath("/invoices");
    revalidatePath(`/clients/${clientId}/invoices`);
    return { ok: true, revision: inv.revision };
  } catch (e) {
    const known = MESSAGES.find(([cls]) => e instanceof cls);
    if (known) return { ok: false, error: known[1] };
    throw e;
  }
}
