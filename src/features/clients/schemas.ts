import { z } from "zod";

export const clientInput = z.object({
  name: z.string().trim().min(1, "Informe o nome"),
  periodStartDay: z.number().int().min(1).max(28),
  dueOffsetDays: z.number().int().min(0).max(30),
  notes: z.string().trim().optional(),
});

export type ClientInput = z.infer<typeof clientInput>;

export const locationInput = z.object({
  clientId: z.string().uuid(),
  iCustomer: z.number().int().positive(),
  name: z.string().trim().min(1, "Informe o nome do local"),
});

export type LocationInput = z.infer<typeof locationInput>;
