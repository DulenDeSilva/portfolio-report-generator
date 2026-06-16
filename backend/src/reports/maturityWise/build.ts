import { sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { yearOf } from "../shared/dates.js";
import type {
  MaturityWiseParams,
  MaturityWiseReport,
  MaturityWiseRow,
  MaturityWiseYearGroup,
} from "./types.js";

const DEFAULT_SCHEDULE = "Schedule C3";
const DEFAULT_PAGE = 22;

/**
 * Build the "Maturity Date wise" report: every holding with a maturity date,
 * sorted ascending by maturity date, grouped by maturity year with a per-year
 * subtotal, followed by the portfolio summary footer.
 */
export function buildMaturityWise(
  master: MasterPortfolio,
  params: MaturityWiseParams = {},
): MaturityWiseReport {
  const scheduleLabel = params.scheduleLabel ?? DEFAULT_SCHEDULE;
  const pageNumber = params.pageNumber ?? DEFAULT_PAGE;
  const asAtLabel = params.asAtLabel ?? master.asAtLabel;

  const eligible = master.holdings
    .filter((h): h is Holding & { maturityDate: Date } => h.maturityDate !== undefined)
    .sort((a, b) => a.maturityDate.getTime() - b.maturityDate.getTime());

  const groups = groupByYear(eligible);
  const subtotal = sum(groups.map((g) => g.subtotal));

  return {
    entity: master.entity,
    asAtLabel,
    title: `Investment Portfolio  - ${asAtLabel}`,
    subtitle: "Maturity Date wise",
    scheduleLabel,
    pageNumber,
    groups,
    footer: {
      subtotal,
      savings: master.summary.savings,
      loans: master.summary.loans,
      totalPortfolio: master.summary.totalPortfolio,
    },
    couponNotes: master.couponRules.map((c) => ({
      fromText: c.fromText,
      toText: c.toText,
      rate: c.rate,
    })),
  };
}

function toRow(h: Holding & { maturityDate: Date }): MaturityWiseRow {
  return {
    fileNo: h.fileNo,
    institution: h.institution,
    type: h.type,
    amount: h.amount,
    interestRate: h.interestRate,
    period: h.period,
    startDate: h.startDate,
    maturityDate: h.maturityDate,
  };
}

function groupByYear(holdings: (Holding & { maturityDate: Date })[]): MaturityWiseYearGroup[] {
  const byYear = new Map<number, MaturityWiseRow[]>();
  for (const h of holdings) {
    const y = yearOf(h.maturityDate);
    let bucket = byYear.get(y);
    if (!bucket) {
      bucket = [];
      byYear.set(y, bucket);
    }
    bucket.push(toRow(h));
  }

  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, rows]) => ({
      year,
      rows,
      subtotal: sum(rows.map((r) => r.amount)),
    }));
}
