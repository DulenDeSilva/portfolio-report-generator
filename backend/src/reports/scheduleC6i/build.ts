import { sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { isDebentureType } from "../shared/classify.js";
import { yearOf } from "../shared/dates.js";
import { institutionName } from "../shared/institutions.js";
import { effectiveRatePercent } from "../shared/rates.js";
import type { ScheduleC6iParams, ScheduleC6iReport, ScheduleC6iRow, ScheduleC6iYearRow } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule - B (6) i";
const DEFAULT_PAGE = 26;

function debentureHoldings(master: MasterPortfolio): Holding[] {
  return master.holdings
    .filter((h) => isDebentureType(h.type) && h.maturityDate)
    .sort((a, b) => a.maturityDate!.getTime() - b.maturityDate!.getTime());
}

/**
 * Debentures sorted by maturity date, grouped by maturity year with annual
 * subtotals. Only TYPE OF INVESTMENT = "Debenture" (not bond variants).
 */
export function buildScheduleC6i(
  master: MasterPortfolio,
  params: ScheduleC6iParams = {},
): ScheduleC6iReport {
  const holdings = debentureHoldings(master);
  const rows: ScheduleC6iRow[] = [];
  const years: ScheduleC6iYearRow[] = [];

  let i = 0;
  while (i < holdings.length) {
    const year = yearOf(holdings[i]!.maturityDate!);
    const group: Holding[] = [];
    while (i < holdings.length && yearOf(holdings[i]!.maturityDate!) === year) {
      group.push(holdings[i]!);
      i++;
    }
    const subtotal = sum(group.map((h) => h.amount));
    years.push({ year, amount: subtotal });
    group.forEach((h, idx) => {
      rows.push({
        fileNo: h.fileNo,
        institution: institutionName(h.institution),
        interestRate: effectiveRatePercent(h),
        period: h.period,
        maturityDate: h.maturityDate!,
        amount: h.amount,
        yearSubtotal: idx === group.length - 1 ? subtotal : undefined,
      });
    });
  }

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: "Debenture Investments - Maturity Date Wise (Annually)",
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    chartColors: params.chartColors,
    rows,
    years,
    grandTotal: sum(rows.map((r) => r.amount)),
  };
}
