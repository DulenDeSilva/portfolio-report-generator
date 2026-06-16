import { type Money, money, sum } from "../../core/money.js";
import type { ComparisonPeriod, Holding, MasterPortfolio } from "../../core/types.js";
import { yearOf } from "../shared/dates.js";
import type { ScheduleC4Params, ScheduleC4Report, ScheduleC4YearRow } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule C(4)";
const DEFAULT_PAGE = 23;

/**
 * Schedule C4 - "Total Investments ... Period wise".
 * Every investment grouped by maturity year (one total per year), then the
 * Savings / Loans / Total Portfolio summary and a Loans current-vs-prior
 * comparison with the increase.
 */
export function buildScheduleC4(
  master: MasterPortfolio,
  params: ScheduleC4Params = {},
): ScheduleC4Report {
  const dated = master.holdings.filter(
    (h): h is Holding & { maturityDate: Date } => h.maturityDate !== undefined,
  );

  const years = groupByYear(dated);
  const totalInvestments = sum(years.map((y) => y.amount));
  const savings = master.summary.savings;
  const loans = master.summary.loans;
  const totalPortfolio = sum([totalInvestments, savings ?? money(0), loans ?? money(0)]);
  const asAtLabel = params.asAtLabel ?? master.asAtLabel;

  const priorPeriod = pickPriorLoans(master.summary.comparisons);
  const prior = params.priorLoans ?? priorPeriod?.loans;
  const priorLabel =
    params.priorLoansLabel ?? priorPeriod?.label ?? "Prior period";
  const current = loans ?? money(0);

  return {
    entity: master.entity,
    asAtLabel,
    title: `Total Investments as at ${asAtLabel} - Period wise`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    years,
    totalInvestments,
    savings,
    loans,
    totalPortfolio,
    loansComparison: {
      currentLabel: `As at ${asAtLabel}`,
      current,
      priorLabel,
      prior,
      increase: prior ? current.minus(prior) : undefined,
    },
  };
}

/** The earliest-dated comparison snapshot that carries a Loans figure. */
function pickPriorLoans(comparisons: ComparisonPeriod[]): ComparisonPeriod | undefined {
  return comparisons
    .filter((c) => c.loans !== undefined)
    .sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0))[0];
}

function groupByYear(holdings: (Holding & { maturityDate: Date })[]): ScheduleC4YearRow[] {
  const byYear = new Map<number, Money>();
  for (const h of holdings) {
    const y = yearOf(h.maturityDate);
    byYear.set(y, (byYear.get(y) ?? money(0)).plus(h.amount));
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, amount]) => ({ year, amount }));
}
