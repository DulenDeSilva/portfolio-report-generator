import type { Money } from "../../core/money.js";

export type InvestmentMaturitiesScope = "month" | "all-months";

/** Monthwise report: every maturity, or only the selected year. */
export type MonthwiseSort = "all" | "year";

export interface InvestmentMaturitiesParams {
  year: number;
  /** Required when scope is "month". */
  month?: number;
  scope?: InvestmentMaturitiesScope;
  /** Used when scope is "all-months". Defaults to the selected year. */
  sort?: MonthwiseSort;
}

export interface InvestmentMaturityRow {
  fileNo: string;
  type: string;
  institution: string;
  investedAmount: Money;
  interestRate?: number;
  period?: string;
  dateToBeReceived: Date;
  typeOfPayment: "Maturity";
}

export interface InvestmentMaturitiesMonthSection {
  month: number;
  year: number;
  monthName: string;
  title: string;
  rows: InvestmentMaturityRow[];
}

export interface InvestmentMaturitiesReport {
  entity: string;
  asAtLabel: string;
  year: number;
  scope: InvestmentMaturitiesScope;
  sort: MonthwiseSort;
  sections: InvestmentMaturitiesMonthSection[];
}
