export class SyncFailedError extends Error {
  constructor(readonly errors: { iCustomer: number; message: string }[]) {
    super(`Falha ao sincronizar com o PortaOne: ${errors.map((e) => `#${e.iCustomer}: ${e.message}`).join("; ")}`);
    this.name = "SyncFailedError";
  }
}

export class SyncBusyError extends Error {
  constructor() {
    super("Outra sincronização está em andamento");
    this.name = "SyncBusyError";
  }
}

export class ClientNotFoundError extends Error {
  constructor() {
    super("Cliente não encontrado");
    this.name = "ClientNotFoundError";
  }
}

export class NoLocationsError extends Error {
  constructor() {
    super("O cliente não tem locais vinculados");
    this.name = "NoLocationsError";
  }
}

/** Conta só existe para período já encerrado. */
export class PeriodOpenError extends Error {
  constructor() {
    super("O período ainda não fechou");
    this.name = "PeriodOpenError";
  }
}

export class InvoiceExistsError extends Error {
  constructor() {
    super("Já existe conta para este cliente e período (use regerar para criar uma nova versão)");
    this.name = "InvoiceExistsError";
  }
}
