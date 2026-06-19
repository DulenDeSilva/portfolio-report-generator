import type { Money } from "../../core/money.js";

export interface ScheduleC3Params {
  /** Defaults to the year on the portfolio header (as-at date). */
  year?: number;
  /** Header label, default "Schedule - C (3)". */
  scheduleLabel?: string;
  /** Annual-report page number footer, default 22. */
  pageNumber?: number;
  /** Override the as-at date label from the master. */
  asAtLabel?: string;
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

export interface ScheduleC3MonthSummary {
  month: number;
  monthName: string;
  fixedDeposits: Money;
  repos: Money;
  debentures: Money;
  total: Money;
}

export interface ScheduleC3SummaryTotals {
  fixedDeposits: Money;
  repos: Money;
  debentures: Money;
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
  summary: {
    year: number;
    months: ScheduleC3MonthSummary[];
    totals: ScheduleC3SummaryTotals;
  };
}
