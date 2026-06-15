import { type Money, formatMoney, money, moneyEquals } from "./money.js";
import type { MasterPortfolio } from "./types.js";

export interface ReconCheck {
  name: string;
  expected: Money;
  actual: Money;
  difference: Money;
  ok: boolean;
}

export interface ReconciliationResult {
  ok: boolean;
  checks: ReconCheck[];
  failures: ReconCheck[];
}

export interface ReconcileOptions {
  /** Absolute tolerance in Rs for equality (default 0.01). */
  tolerance?: string;
}

function check(
  name: string,
  expected: Money,
  actual: Money,
  tolerance: string,
): ReconCheck {
  const difference = actual.minus(expected);
  return {
    name,
    expected,
    actual,
    difference,
    ok: moneyEquals(expected, actual, tolerance),
  };
}

/**
 * Verify the internal arithmetic of a parsed master:
 *  - each section's holdings sum to its declared "Total <section>" row;
 *  - the sum of section totals equals Total Investments;
 *  - Total Investments + Savings = Sub Total;
 *  - Sub Total + Loans = Total Portfolio.
 */
export function reconcileMaster(
  master: MasterPortfolio,
  options: ReconcileOptions = {},
): ReconciliationResult {
  const tolerance = options.tolerance ?? "0.01";
  const checks: ReconCheck[] = [];

  // 1. Per-section: computed holdings vs declared section total.
  let sectionTotalSum = money(0);
  for (const section of master.sections) {
    sectionTotalSum = sectionTotalSum.plus(section.declaredTotal);
    checks.push(
      check(
        `Section "${section.label}": holdings sum vs declared total`,
        section.declaredTotal,
        section.computedTotal,
        tolerance,
      ),
    );
  }

  const { totalInvestments, savings, subTotal, loans, totalPortfolio } = master.summary;

  // 2. Sum of section totals = Total Investments.
  if (totalInvestments !== undefined) {
    checks.push(
      check("Σ section totals = Total Investments", totalInvestments, sectionTotalSum, tolerance),
    );
  }

  // 3. Total Investments + Savings = Sub Total.
  if (totalInvestments !== undefined && savings !== undefined && subTotal !== undefined) {
    checks.push(
      check(
        "Total Investments + Savings = Sub Total",
        subTotal,
        totalInvestments.plus(savings),
        tolerance,
      ),
    );
  }

  // 4. Sub Total + Loans = Total Portfolio.
  if (subTotal !== undefined && loans !== undefined && totalPortfolio !== undefined) {
    checks.push(
      check(
        "Sub Total + Loans = Total Portfolio",
        totalPortfolio,
        subTotal.plus(loans),
        tolerance,
      ),
    );
  }

  const failures = checks.filter((c) => !c.ok);
  return { ok: failures.length === 0, checks, failures };
}

export class ReconciliationError extends Error {
  constructor(public readonly result: ReconciliationResult) {
    super(
      "Master reconciliation failed:\n" +
        result.failures
          .map(
            (f) =>
              `  - ${f.name}: expected ${formatMoney(f.expected)}, got ${formatMoney(
                f.actual,
              )} (diff ${formatMoney(f.difference)})`,
          )
          .join("\n"),
    );
    this.name = "ReconciliationError";
  }
}

/** Reconcile and throw a {@link ReconciliationError} if any check fails. */
export function assertReconciled(master: MasterPortfolio, options?: ReconcileOptions): ReconciliationResult {
  const result = reconcileMaster(master, options);
  if (!result.ok) throw new ReconciliationError(result);
  return result;
}
