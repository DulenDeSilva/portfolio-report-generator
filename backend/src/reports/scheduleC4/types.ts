import type { Money } from "../../core/money.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface ScheduleC4Params {
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
  /** Portfolio as-at date for the first loans balance. ISO `YYYY-MM-DD` or a display label. */
  loansAsAtDate?: string;
  loansAsAtAmount?: number | string;
  /** Earlier or other date to compare. ISO `YYYY-MM-DD` or a display label. */
  loansCompareDate?: string;
  loansCompareAmount?: number | string;
}

export interface LoansToMembersComparison {
  asAtLabel: string;
  asAtAmount: Money;
  compareLabel: string;
  compareAmount: Money;
  /** Increase when the as-at balance is higher; otherwise Decrease. */
  direction: "Increase" | "Decrease";
  difference: Money;
}

export interface ScheduleC4YearRow {
  year: number;
  amount: Money;
}

export interface ScheduleC4Report {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  chartColors?: ChartColorMap;
  years: ScheduleC4YearRow[];
  /** Sum of all year maturity totals. */
  totalMaturities: Money;
  savings?: Money;
  loans?: Money;
  totalPortfolio?: Money;
  /** Present when both loans balances were entered at generation. */
  loansComparison?: LoansToMembersComparison;
}
