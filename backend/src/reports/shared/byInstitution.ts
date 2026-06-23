import { type Money, money, sum } from "../../core/money.js";
import type { Holding } from "../../core/types.js";
import { institutionName } from "./institutions.js";

export interface InstitutionRow {
  institution: string;
  amount: Money;
  /** Fraction of the grand total (0..1). */
  share: number;
}

export interface InstitutionBreakdown {
  rows: InstitutionRow[];
  total: Money;
}

export type InstitutionSort = "amount" | "share";

export interface GroupByInstitutionOptions {
  sortBy?: InstitutionSort;
  order?: "asc" | "desc";
}

/**
 * Pool holdings by canonical institution name and compute each bank's share of
 * the grand total.
 */
export function groupByInstitution(
  holdings: Holding[],
  options: GroupByInstitutionOptions = {},
): InstitutionBreakdown {
  const sortBy = options.sortBy ?? "amount";
  const order = options.order ?? "asc";
  const map = new Map<string, Money>();
  for (const h of holdings) {
    const name = institutionName(h.institution);
    map.set(name, (map.get(name) ?? money(0)).plus(h.amount));
  }
  const total = sum(map.values());
  const rows: InstitutionRow[] = [...map.entries()]
    .map(([institution, amount]) => ({
      institution,
      amount,
      share: total.isZero() ? 0 : amount.div(total).toNumber(),
    }))
    .sort((a, b) => {
      if (sortBy === "share") {
        const diff = a.share - b.share;
        return order === "asc" ? diff : -diff;
      }
      const cmp = a.amount.comparedTo(b.amount);
      return order === "asc" ? cmp : -cmp;
    });
  return { rows, total };
}
