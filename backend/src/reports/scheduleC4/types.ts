import type { Money } from "../../core/money.js";

export interface ScheduleC4Params {
  scheduleLabel?: string;
  pageNumber?: number;
  asAtLabel?: string;
  /** Override the prior-period Loans figure (else read from master comparison). */
  priorLoans?: Money;
  priorLoansLabel?: string;
}

export interface ScheduleC4YearRow {
  year: number;
  amount: Money;
}

export interface LoansComparison {
  currentLabel: string;
  current: Money;
  priorLabel: string;
  prior?: Money;
  increase?: Money;
}

export interface ScheduleC4Report {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  /** Total maturity per year (all investment types). */
  years: ScheduleC4YearRow[];
  /** Sum of year rows = Total Investments. */
  totalInvestments: Money;
  savings?: Money;
  loans?: Money;
  /** Investments + savings + loans (sheet labels this "Total Investments"). */
  totalPortfolio: Money;
  loansComparison: LoansComparison;
}
