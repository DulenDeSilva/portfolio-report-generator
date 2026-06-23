import type { Money } from "../../core/money.js";

export interface ScheduleC4Params {
  scheduleLabel?: string;
  pageNumber?: number;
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
  years: ScheduleC4YearRow[];
  /** Sum of all year maturity totals. */
  totalMaturities: Money;
  savings?: Money;
  loans?: Money;
  totalPortfolio?: Money;
}
