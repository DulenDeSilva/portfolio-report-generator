import type { Money } from "../../core/money.js";

export interface ScheduleC6iParams {
  scheduleLabel?: string;
  pageNumber?: number;
  asAtLabel?: string;
}

export interface ScheduleC6iRow {
  fileNo: string;
  institution: string;
  interestRate?: number;
  period?: string;
  maturityDate: Date;
  amount: Money;
}

export interface ScheduleC6iYearGroup {
  year: number;
  rows: ScheduleC6iRow[];
  subtotal: Money;
}

export interface ScheduleC6iReport {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  groups: ScheduleC6iYearGroup[];
  /** Per-year totals for the maturity-profile chart. */
  chart: { year: number; amount: Money }[];
  grandTotal: Money;
}
