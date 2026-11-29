import { asc, eq, ilike, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { accessLocations, clients, poCustomers } from "@/db/schema";
import { historyStart } from "@/lib/time";
import { toBillingType } from "./billing";
import { clientInput, locationInput, type ClientInput, type LocationInput } from "./schemas";

export class ConflictError extends Error {
  constructor(readonly code: "LOCATION_ALREADY_LINKED") {
    super(code);
    this.name = "ConflictError";
  }
}

export class NotFoundError extends Error {
  constructor(readonly code: "PO_CUSTOMER_NOT_FOUND" | "CLIENT_NOT_FOUND") {
    super(code);
    this.name = "NotFoundError";
  }
}

const toRow = (d: ReturnType<typeof clientInput.parse>) => ({
  ...d,
  email: d.email ?? null,
  minBalance: d.minBalance == null ? null : d.minBalance.toFixed(2),
});

export async function createClient(db: Db, input: ClientInput) {
  const data = clientInput.parse(input);
  const [row] = await db.insert(clients).values(toRow(data)).returning();
  return row;
}

export async function updateClient(db: Db, id: string, input: ClientInput & { active?: boolean }) {
  const { active, ...rest } = input;
  const data = clientInput.parse(rest);
  const [row] = await db
    .update(clients)
    .set({ ...toRow(data), ...(active === undefined ? {} : { active }) })
    .where(eq(clients.id, id))
    .returning();
  if (!row) throw new NotFoundError("CLIENT_NOT_FOUND");
  return row;
}

type AddLocationOptions = { now?: () => Date; onLinked?: (iCustomer: number) => void };

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

export async function addLocation(db: Db, input: LocationInput, opts: AddLocationOptions = {}) {
  const data = locationInput.parse(input);
  const now = (opts.now ?? (() => new Date()))();
  const [po] = await db.select().from(poCustomers).where(eq(poCustomers.iCustomer, data.iCustomer));
  if (!po) throw new NotFoundError("PO_CUSTOMER_NOT_FOUND");

  const [{ next }] = await db
    .select({ next: sql<number>`coalesce(max(${accessLocations.sortOrder}), -1) + 1` })
    .from(accessLocations)
    .where(eq(accessLocations.clientId, data.clientId));
  const from = historyStart(now); // dashboard: semanas completas do mês anterior (seg da semana do dia 1º)

  let row;
  try {
    [row] = await db
      .insert(accessLocations)
      .values({ ...data, sortOrder: Number(next), firstSyncedFrom: from })
      .returning();
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("LOCATION_ALREADY_LINKED");
    throw err;
  }
  opts.onLinked?.(data.iCustomer);
  return row;
}

export async function removeLocation(db: Db, id: string): Promise<void> {
  await db.delete(accessLocations).where(eq(accessLocations.id, id));
}

/** Customers do PortaOne que ainda não pertencem a nenhum local (busca opcional por nome). */
export async function listUnlinkedPoCustomers(db: Db, q?: string) {
  const rows = await db
    .select({ iCustomer: poCustomers.iCustomer, name: poCustomers.name, companyname: poCustomers.companyname })
    .from(poCustomers)
    .leftJoin(accessLocations, eq(accessLocations.iCustomer, poCustomers.iCustomer))
    .where(
      q?.trim()
        ? sql`${accessLocations.id} is null and ${ilike(poCustomers.name, `%${q.trim()}%`)}`
        : isNull(accessLocations.id),
    )
    .orderBy(asc(poCustomers.name));
  return rows;
}

export async function listClients(db: Db) {
  const rows = await db
    .select({
      id: clients.id,
      name: clients.name,
      periodStartDay: clients.periodStartDay,
      dueOffsetDays: clients.dueOffsetDays,
      billingType: clients.billingType,
      minBalance: clients.minBalance,
      email: clients.email,
      active: clients.active,
      locationCount: sql<number>`count(${accessLocations.id})::int`,
    })
    .from(clients)
    .leftJoin(accessLocations, eq(accessLocations.clientId, clients.id))
    .groupBy(clients.id)
    .orderBy(asc(clients.name));
  return rows;
}

export async function getClientWithLocations(db: Db, id: string) {
  const [client] = await db.select().from(clients).where(eq(clients.id, id));
  if (!client) return null;
  const locations = await db
    .select({
      id: accessLocations.id,
      name: accessLocations.name,
      iCustomer: accessLocations.iCustomer,
      sortOrder: accessLocations.sortOrder,
      poName: poCustomers.name,
    })
    .from(accessLocations)
    .innerJoin(poCustomers, eq(poCustomers.iCustomer, accessLocations.iCustomer))
    .where(eq(accessLocations.clientId, id))
    .orderBy(asc(accessLocations.sortOrder));
  return { ...client, billingType: toBillingType(client.billingType), locations };
}
