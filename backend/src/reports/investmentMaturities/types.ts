import type { Money } from "../../core/money.js";

export type InvestmentMaturitiesScope = "month" | "all-months";

export interface InvestmentMaturitiesParams {
  year: number;
  /** Required when scope is "month". */
  month?: number;
  scope?: InvestmentMaturitiesScope;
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
  monthName: string;
  title: string;
  rows: InvestmentMaturityRow[];
}

export interface InvestmentMaturitiesReport {
  entity: string;
  asAtLabel: string;
  year: number;
  scope: InvestmentMaturitiesScope;
  sections: InvestmentMaturitiesMonthSection[];
}
