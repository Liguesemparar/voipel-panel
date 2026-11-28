"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { reportSettingsInput, saveReportSettings } from "@/features/settings/report-settings";
import { requireUser } from "@/lib/auth-server";

export type SettingsActionState = { error?: string; ok?: boolean };

export async function saveReportSettingsAction(_prev: SettingsActionState, form: FormData): Promise<SettingsActionState> {
  const user = await requireUser();
  try {
    const input = reportSettingsInput.parse({
      headerTitle: String(form.get("headerTitle") ?? ""),
      headerText: String(form.get("headerText") ?? ""),
      footerText: String(form.get("footerText") ?? ""),
      showLogo: form.has("showLogo") && form.get("showLogo") !== "false",
    });
    await saveReportSettings(getDb(), input, user.userId);
  } catch (e) {
    if (e instanceof ZodError) return { error: e.issues.map((i) => i.message).join(" ") };
    throw e;
  }
  revalidatePath("/settings");
  return { ok: true };
}
