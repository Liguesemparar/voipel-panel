// Constantes sem dependência de servidor: usadas também pelos formulários (client components).
export const BILLING_TYPES = ["prepaid", "postpaid"] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const BILLING_LABEL: Record<BillingType, string> = { prepaid: "Pré-pago", postpaid: "Pós-pago" };

export const toBillingType = (v: string | null | undefined): BillingType => (v === "postpaid" ? "postpaid" : "prepaid");
