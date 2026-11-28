import Decimal from "decimal.js-light";

const Money = Decimal.clone({ precision: 30, rounding: Decimal.ROUND_HALF_UP });

/** Soma valores monetários (strings) sem perda e devolve com 6 casas. */
export function sumMoney(values: string[]): string {
  return values.reduce((acc, v) => acc.plus(new Money(v)), new Money(0)).toFixed(6);
}

/** Formata como `R$ 1.234,56` (half-up, 2 casas) — arredonda só aqui, depois de somar. */
export function formatBRL(value: string): string {
  const rounded = new Money(value).toDecimalPlaces(2);
  const negative = rounded.isNegative() && !rounded.isZero();
  const [int, frac] = rounded.abs().toFixed(2).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}R$ ${grouped},${frac}`;
}

export function negateMoney(value: string): string {
  return new Money(value).negated().toFixed(6);
}
