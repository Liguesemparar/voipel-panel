/** Orçamento de tempo de uma execução de sync (a função da Vercel tem limite de 300 s). */
export const SYNC_BUDGET_MS = 240_000;

/** No cron (sync + contas na mesma função de 300 s): a sincronização usa até isto; o resto fica para as contas. */
export const CRON_SYNC_BUDGET_MS = 120_000;
/** Orçamento do job de contas no cron: só começa nova conta antes disso (cada conta pode levar até ~1 min). */
export const CRON_BILLING_BUDGET_MS = 100_000;
