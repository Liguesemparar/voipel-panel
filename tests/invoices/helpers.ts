import type { InvoiceStorage } from "@/features/invoices/storage";
import type { PortaOneClient } from "@/lib/portaone/client";
import type { PoCustomer, PoXdr } from "@/lib/portaone/types";
import * as f from "../fixtures/xdrs";

export function memoryStorage() {
  const files = new Map<string, Buffer>();
  const storage: InvoiceStorage = {
    async put(key, data) {
      files.set(key, Buffer.from(data));
    },
    async get(key) {
      return files.get(key) ?? null;
    },
  };
  return { storage, files };
}

export function fakePo(over: Partial<PortaOneClient> & { xdrs?: PoXdr[] } = {}) {
  const windows: { iCustomer: number; from: Date; to: Date }[] = [];
  const po: PortaOneClient = {
    async getCustomerList() {
      return [];
    },
    async getCustomerInfo() {
      return { i_customer: 28518, name: "Pre", balance: -75.84 } as PoCustomer;
    },
    async getXdrs({ iCustomer, from, to }) {
      windows.push({ iCustomer, from, to });
      return over.xdrs ?? [{ ...f.outFixed, connect_time: "2026-10-07 15:31:21", charged_amount: 9.5 }, f.manualCharge];
    },
    ...over,
  };
  return { po, windows };
}
