import { Decimal } from "decimal.js";

// Money is handled with decimal.js to avoid binary float drift. All portfolio
// amounts are in Sri Lankan Rupees (Rs) with 2 decimal places.
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type Money = Decimal;

export function money(value: Decimal.Value | null | undefined): Money {
  if (value === null || value === undefined || value === "") {
    return new Decimal(0);
  }
  const d = new Decimal(value);
  return d.isFinite() ? d : new Decimal(0);
}

export function sum(values: Iterable<Money>): Money {
  let acc = new Decimal(0);
  for (const v of values) acc = acc.plus(v);
  return acc;
}

/** Round to 2 decimal places (banker-free, half-up) for display/comparison. */
export function round2(value: Money): Money {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Whether two money values are equal within a tolerance. Default tolerance is
 * 1 cent (0.01) which absorbs rounding noise in the source spreadsheet.
 */
export function moneyEquals(a: Money, b: Money, tolerance: Decimal.Value = "0.01"): boolean {
  return a.minus(b).abs().lessThanOrEqualTo(new Decimal(tolerance));
}

/** Format a money value like the reports: 1,234,567.89 */
export function formatMoney(value: Money): string {
  const fixed = round2(value).toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  const negative = intPart.startsWith("-");
  const digits = negative ? intPart.slice(1) : intPart;
  const withSep = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${withSep}.${decPart}`;
}

/** Nearest whole rupee, half up. */
export function wholeRupees(value: Money): number {
  return value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/** Format a money value rounded to a whole rupee: 1,234,568 */
export function formatWhole(value: Money): string {
  const rounded = value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
  const negative = rounded.startsWith("-");
  const digits = negative ? rounded.slice(1) : rounded;
  const withSep = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${withSep}`;
}

export { Decimal };
