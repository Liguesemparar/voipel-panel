import { z } from "zod";
import { BILLING_TYPES } from "./billing";

export const clientInput = z.object({
  name: z.string().trim().min(1, "Informe o nome"),
  periodStartDay: z.number().int().min(1).max(28),
  dueOffsetDays: z.number().int().min(0).max(30),
  notes: z.string().trim().optional(),
  email: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().toLowerCase().email("E-mail inválido").nullable().optional()),
  billingType: z.enum(BILLING_TYPES).default("prepaid"),
  minBalance: z.number().min(0).max(1_000_000).nullable().optional(),
});

export type ClientInput = z.input<typeof clientInput>;

export const locationInput = z.object({
  clientId: z.string().uuid(),
  iCustomer: z.number().int().positive(),
  name: z.string().trim().min(1, "Informe o nome do local"),
});

export type LocationInput = z.infer<typeof locationInput>;
