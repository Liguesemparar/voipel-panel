/** XDR (chamada ou lançamento) como devolvido por `Customer/get_customer_xdrs`. */
export type PoXdr = {
  i_xdr: number;
  i_customer: number;
  i_service: number;
  /** UTC, `YYYY-MM-DD HH:mm:ss` */
  connect_time: string;
  CLI?: string;
  CLD?: string;
  description?: string;
  destination?: string;
  account_id?: string;
  charged_amount: number;
  charged_quantity?: number;
  bit_flags?: number;
  call_id?: string;
  xdr_type?: string;
  [key: string]: unknown;
};

export type PoCustomer = {
  i_customer: number;
  name: string;
  companyname?: string;
  balance: number;
  bill_status?: string;
  [key: string]: unknown;
};
