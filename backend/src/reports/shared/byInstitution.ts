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

/**
 * Pool holdings by canonical institution name and compute each bank's share of
 * the grand total. Rows are sorted by amount (ascending by default, matching
 * the source schedules' "sort amounts in ascending order" note).
 */
export function groupByInstitution(
  holdings: Holding[],
  order: "asc" | "desc" = "asc",
): InstitutionBreakdown {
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
    .sort((a, b) =>
      order === "asc" ? a.amount.comparedTo(b.amount) : b.amount.comparedTo(a.amount),
    );
  return { rows, total };
}
