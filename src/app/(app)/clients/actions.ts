"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { buildSyncDeps } from "@/features/sync/deps";
import { syncPoCustomers } from "@/features/sync/customer-sync";
import { runSync } from "@/features/sync/run-sync";
import {
  addLocation,
  ConflictError,
  createClient,
  NotFoundError,
  removeLocation,
  updateClient,
} from "@/features/clients/service";
import { runInBackground } from "@/lib/background";
import { requireUser } from "@/lib/auth-server";

export type ActionState = { error?: string; ok?: boolean };

const num = (v: FormDataEntryValue | null) => Number(v);

export async function createClientAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  let id: string;
  try {
    const c = await createClient(getDb(), {
      name: String(form.get("name") ?? ""),
      periodStartDay: num(form.get("periodStartDay")),
      dueOffsetDays: num(form.get("dueOffsetDays")),
      notes: String(form.get("notes") ?? "") || undefined,
    });
    id = c.id;
  } catch {
    return { error: "Dados inválidos: confira o nome, o dia inicial (1–28) e o vencimento (0–30 dias)." };
  }
  revalidatePath("/clients");
  redirect(`/clients/${id}/locations`);
}

export async function updateClientAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  try {
    await updateClient(getDb(), id, {
      name: String(form.get("name") ?? ""),
      periodStartDay: num(form.get("periodStartDay")),
      dueOffsetDays: num(form.get("dueOffsetDays")),
      notes: String(form.get("notes") ?? "") || undefined,
      active: form.has("active") && form.get("active") !== "false",
    });
  } catch {
    return { error: "Dados inválidos: confira o nome, o dia inicial (1–28) e o vencimento (0–30 dias)." };
  }
  revalidatePath("/clients");
  revalidatePath(`/clients/${id}`);
  return { ok: true };
}

export async function addLocationAction(clientId: string, form: FormData): Promise<void> {
  await requireUser();
  const iCustomer = num(form.get("iCustomer"));
  try {
    await addLocation(
      getDb(),
      { clientId, iCustomer, name: String(form.get("name") ?? "") },
      {
        onLinked: (i) =>
          runInBackground(() => {
            const to = new Date();
            const from = new Date(to);
            from.setUTCMonth(from.getUTCMonth() - 1);
            return runSync(buildSyncDeps(), { kind: "backfill", iCustomers: [i], window: { from, to } });
          }),
      },
    );
  } catch (e) {
    if (e instanceof ConflictError || e instanceof NotFoundError) {
      redirect(`/clients/${clientId}/locations?erro=${e.code}`);
    }
    throw e;
  }
  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/locations`);
}

export async function removeLocationAction(clientId: string, locationId: string): Promise<void> {
  await requireUser();
  await removeLocation(getDb(), locationId);
  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/locations`);
}

export async function refreshPoCustomersAction(clientId: string): Promise<void> {
  await requireUser();
  const deps = buildSyncDeps();
  await syncPoCustomers(deps);
  revalidatePath(`/clients/${clientId}/locations`);
}
