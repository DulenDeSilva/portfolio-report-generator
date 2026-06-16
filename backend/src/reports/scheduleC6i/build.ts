import { sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { institutionName } from "../shared/institutions.js";
import { yearOf } from "../shared/dates.js";
import type {
  ScheduleC6iParams,
  ScheduleC6iReport,
  ScheduleC6iRow,
  ScheduleC6iYearGroup,
} from "./types.js";

const DEFAULT_SCHEDULE = "Schedule C(6) i";
const DEFAULT_PAGE = 26;

/**
 * Schedule C6i - "Debenture Investments - Maturity Date Wise (Annually)".
 * Every debenture-section holding sorted by maturity date, grouped by maturity
 * year with a per-year subtotal; year totals feed the maturity-profile chart.
 */
export function buildScheduleC6i(
  master: MasterPortfolio,
  params: ScheduleC6iParams = {},
): ScheduleC6iReport {
  const eligible = master.holdings
    .filter(
      (h): h is Holding & { maturityDate: Date } =>
        h.section === "DEBENTURES" && h.maturityDate !== undefined,
    )
    .sort((a, b) => a.maturityDate.getTime() - b.maturityDate.getTime());

  const groups = groupByYear(eligible);
  const grandTotal = sum(groups.map((g) => g.subtotal));
  const asAtLabel = params.asAtLabel ?? master.asAtLabel;

  return {
    entity: master.entity,
    asAtLabel,
    title: "Debenture Investments - Maturity Date Wise (Annually)",
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    groups,
    chart: groups.map((g) => ({ year: g.year, amount: g.subtotal })),
    grandTotal,
  };
}

function toRow(h: Holding & { maturityDate: Date }): ScheduleC6iRow {
  return {
    fileNo: h.fileNo,
    institution: institutionName(h.institution),
    interestRate: h.interestRate,
    period: h.period,
    maturityDate: h.maturityDate,
    amount: h.amount,
  };
}

function groupByYear(holdings: (Holding & { maturityDate: Date })[]): ScheduleC6iYearGroup[] {
  const byYear = new Map<number, ScheduleC6iRow[]>();
  for (const h of holdings) {
    const y = yearOf(h.maturityDate);
    const bucket = byYear.get(y) ?? [];
    bucket.push(toRow(h));
    byYear.set(y, bucket);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, rows]) => ({ year, rows, subtotal: sum(rows.map((r) => r.amount)) }));
}
