import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { xdrs } from "@/db/schema";
import { classifyXdr } from "@/lib/portaone/classify";
import type { PoXdr } from "@/lib/portaone/types";
import { fromApiUtc } from "@/lib/time";

const BATCH = 500;

function toRow(x: PoXdr): typeof xdrs.$inferInsert {
  return {
    iXdr: x.i_xdr,
    iCustomer: x.i_customer,
    kind: classifyXdr(x),
    callId: x.call_id ?? null,
    connectTime: fromApiUtc(x.connect_time),
    cli: x.CLI ?? null,
    cld: x.CLD ?? null,
    description: x.description ?? null,
    destination: x.destination ?? null,
    accountId: x.account_id ?? null,
    chargedAmount: x.charged_amount.toFixed(6),
    chargedQuantity: x.charged_quantity ?? null,
    raw: x,
  };
}

/** Idempotente: o mesmo `i_xdr` atualiza a linha existente. Devolve quantas linhas processou. */
export async function upsertXdrs(db: Db, list: PoXdr[]): Promise<number> {
  for (let i = 0; i < list.length; i += BATCH) {
    const rows = list.slice(i, i + BATCH).map(toRow);
    await db
      .insert(xdrs)
      .values(rows)
      .onConflictDoUpdate({
        target: xdrs.iXdr,
        set: {
          iCustomer: sql`excluded.i_customer`,
          kind: sql`excluded.kind`,
          callId: sql`excluded.call_id`,
          connectTime: sql`excluded.connect_time`,
          cli: sql`excluded.cli`,
          cld: sql`excluded.cld`,
          description: sql`excluded.description`,
          destination: sql`excluded.destination`,
          accountId: sql`excluded.account_id`,
          chargedAmount: sql`excluded.charged_amount`,
          chargedQuantity: sql`excluded.charged_quantity`,
          raw: sql`excluded.raw`,
        },
      });
  }
  return list.length;
}
