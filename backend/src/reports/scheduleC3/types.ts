import type { Money } from "../../core/money.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface ScheduleC3Params {
  /** Defaults to the year on the portfolio header (as-at date). */
  year?: number;
  /** Header label, default "Schedule - C (3)". */
  scheduleLabel?: string;
  /** Annual-report page number footer, default 22. */
  pageNumber?: number;
  /** Override the as-at date label from the master. */
  asAtLabel?: string;
  chartColors?: ChartColorMap;
}

export interface ScheduleC3Row {
  fileNo: string;
  institution: string;
  type: string;
  interestRate?: number;
  period?: string;
  maturityDate: Date;
  amount: Money;
  /** Populated on the last row of each maturity-month group. */
  monthSubtotal?: Money;
}

/** One investment-type column in the Summary cross-tab. */
export interface ScheduleC3SummaryType {
  /** Raw type label from the portfolio (e.g. "FD", "Repo"). */
  type: string;
  /** Column header label (e.g. "Fixed Deposits"). */
  label: string;
}

export interface ScheduleC3MonthSummary {
  month: number;
  monthName: string;
  /** Amounts keyed by raw investment type. */
  byType: Record<string, Money>;
  total: Money;
}

export interface ScheduleC3Summary {
  year: number;
  /** Investment types present in this year's maturities, in first-seen order. */
  types: ScheduleC3SummaryType[];
  months: ScheduleC3MonthSummary[];
  totalsByType: Record<string, Money>;
  total: Money;
}

export interface ScheduleC3Report {
  entity: string;
  asAtLabel: string;
  year: number;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  rows: ScheduleC3Row[];
  grandTotal: Money;
  summary: ScheduleC3Summary;
  chartColors?: ChartColorMap;
}
