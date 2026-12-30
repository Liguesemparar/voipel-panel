const NETWORK = new Set(["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "ECONNRESET", "EAI_AGAIN", "EPIPE"]);
const POOL_MESSAGES = [/timeout exceeded when trying to connect/i, /connection terminated/i, /connection (?:timeout|refused)/i];

/**
 * O erro diz que o banco está INACESSÍVEL (quota estourada, sem conexões, caiu, rede) e não que a consulta ou a
 * migration está errada? Sobe pela cadeia de `cause` (o Drizzle embrulha o erro do `pg`). Senha recusada (28xxx),
 * SQL inválido e violações de constraint NÃO contam: continuam sendo erros de verdade.
 */
export function isDbUnavailable(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && typeof e === "object" && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    const { code, message } = e as { code?: unknown; message?: unknown };
    if (typeof code === "string") {
      if (NETWORK.has(code) || code.startsWith("53") || code.startsWith("08") || code === "57P03") return true;
    }
    if (typeof message === "string" && POOL_MESSAGES.some((re) => re.test(message))) return true;
  }
  return false;
}
