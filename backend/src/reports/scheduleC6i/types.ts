import type { Money } from "../../core/money.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface ScheduleC6iParams {
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
}

export interface ScheduleC6iRow {
  fileNo: string;
  institution: string;
  interestRate?: number;
  period?: string;
  maturityDate: Date;
  amount: Money;
  /** Year subtotal on the last row of each maturity-year group. */
  yearSubtotal?: Money;
}

export interface ScheduleC6iYearRow {
  year: number;
  amount: Money;
}

export interface ScheduleC6iReport {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  chartColors?: ChartColorMap;
  rows: ScheduleC6iRow[];
  years: ScheduleC6iYearRow[];
  grandTotal: Money;
}
