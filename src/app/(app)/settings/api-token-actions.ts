"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { createApiToken, revokeApiToken } from "@/features/api-tokens/service";
import { requireAdmin } from "@/lib/auth-server";

/** `token` só vem na resposta da criação: é a única vez em que o texto completo existe. */
export type ApiTokenActionState = { error?: string; token?: string };

export async function createApiTokenAction(_prev: ApiTokenActionState, form: FormData): Promise<ApiTokenActionState> {
  const user = await requireAdmin();
  try {
    const { token } = await createApiToken(getDb(), { name: String(form.get("name") ?? "") }, user.userId);
    revalidatePath("/settings");
    return { token };
  } catch (e) {
    if (e instanceof ZodError) return { error: e.issues.map((i) => i.message).join(" ") };
    throw e;
  }
}

export async function revokeApiTokenAction(id: string): Promise<{ ok?: boolean; error?: string }> {
  await requireAdmin();
  const revoked = await revokeApiToken(getDb(), id);
  if (!revoked) return { error: "Token não encontrado ou já revogado." };
  revalidatePath("/settings");
  return { ok: true };
}
