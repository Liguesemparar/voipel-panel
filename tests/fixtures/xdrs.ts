import type { PoXdr } from "@/lib/portaone/types";

/** Amostras no formato real da API; telefones e IDs fictícios (dados mascarados). */
const base = {
  i_xdr: 1,
  i_customer: 28518,
  i_service: 3,
  connect_time: "2026-10-07 15:31:21",
  charged_amount: 0,
  charged_quantity: 60,
  xdr_type: "account",
} satisfies Partial<PoXdr>;

export const outFixed: PoXdr = {
  ...base,
  i_xdr: 101,
  description: "1_BR-21_RJO_OI-Fixed",
  account_id: "55000000000490",
  CLI: "2100000001",
  CLD: "552100000002",
  charged_amount: 0.16,
  charged_quantity: 120,
  bit_flags: 4,
};

export const outCell: PoXdr = {
  ...outFixed,
  i_xdr: 102,
  description: "2_BR-21_Outras-Cell",
  CLD: "5521900000003",
  charged_amount: 0.3,
};

export const didLegIn8: PoXdr = {
  ...base,
  i_xdr: 201,
  description: "DID_EXEMPLO_WAP_1",
  account_id: "552100000010",
  CLI: "21900000004",
  CLD: "552100000010",
  bit_flags: 8,
  call_id: "call-A",
};

export const didLegIn12: PoXdr = { ...didLegIn8, i_xdr: 202, bit_flags: 12 };

export const didPortIn: PoXdr = { ...didLegIn8, i_xdr: 203, description: "DID_PORT_EXEMPLO_ENV2" };

export const voipToVoip: PoXdr = {
  ...base,
  i_xdr: 301,
  description: "Brasil - VOIP_TO_VOIP",
  account_id: "55000000000490",
  CLI: "21900000004",
  CLD: "55000000000490",
  bit_flags: 8,
  call_id: "call-A",
};

export const inBitFlags8NoDid: PoXdr = {
  ...base,
  i_xdr: 401,
  description: "Brasil - Entrante",
  account_id: "55000000000494",
  bit_flags: 8,
};

export const manualCharge: PoXdr = {
  ...base,
  i_xdr: 501,
  i_service: 1,
  description: "Balance adjustment - Manual Charge",
  CLI: "Balance Adjustment",
  CLD: "2 LINHAS C/5 CANAIS - 09/2026",
  charged_amount: 58,
  xdr_type: "customer",
  bit_flags: 0,
};

export const manualCredit: PoXdr = {
  ...manualCharge,
  i_xdr: 502,
  description: "Balance adjustment - Manual Credit",
  CLD: "Crédito manual",
  charged_amount: -80,
};

export const otherService: PoXdr = { ...base, i_xdr: 601, i_service: 2, description: "Outro serviço" };
