import { getDb } from "@/db/client";
import { getEmailConfig, getEmailSender } from "@/features/email";
import type { DeliveryDeps } from "./delivery";
import { getInvoiceStorage } from "./storage";

/** Dependências reais do envio (banco, armazenamento, provedor de e-mail e configuração a partir do ambiente). */
export function buildDeliveryDeps(): DeliveryDeps {
  return { db: getDb(), storage: getInvoiceStorage(), sender: getEmailSender(), config: getEmailConfig() };
}
