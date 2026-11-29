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
import { historyStart } from "@/lib/time";

export type ActionState = { error?: string; ok?: boolean };

const num = (v: FormDataEntryValue | null) => Number(v);
const minBalance = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim().replace(",", ".");
  return s === "" ? null : Number(s);
};
const billingType = (v: FormDataEntryValue | null) => (String(v) === "postpaid" ? "postpaid" : "prepaid");

export async function createClientAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  let id: string;
  try {
    const c = await createClient(getDb(), {
      name: String(form.get("name") ?? ""),
      periodStartDay: num(form.get("periodStartDay")),
      dueOffsetDays: num(form.get("dueOffsetDays")),
      notes: String(form.get("notes") ?? "") || undefined,
      billingType: billingType(form.get("billingType")),
      minBalance: minBalance(form.get("minBalance")),
      email: String(form.get("email") ?? ""),
    });
    id = c.id;
  } catch {
    return { error: "Dados inválidos: confira o nome, o e-mail, o dia inicial (1–28) e o vencimento (0–30 dias)." };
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
      billingType: billingType(form.get("billingType")),
      minBalance: minBalance(form.get("minBalance")),
      email: String(form.get("email") ?? ""),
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
            return runSync(buildSyncDeps(), { kind: "backfill", iCustomers: [i], window: { from: historyStart(to), to } });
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
