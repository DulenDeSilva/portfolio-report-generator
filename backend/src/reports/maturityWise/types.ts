import type { Money } from "../../core/money.js";
import type { PortfolioBreakdown } from "../shared/portfolioBreakdown.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface MaturityWiseParams {
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
}

export interface MaturityWiseRow {
  fileNo: string;
  institution: string;
  type: string;
  amount: Money;
  interestRate?: number;
  period?: string;
  startDate?: Date;
  maturityDate: Date;
  /** Set on the last row of each maturity-year group. */
  yearSubtotal?: Money;
}

export interface MaturityWiseYearGroup {
  year: number;
  subtotal: Money;
  rowCount: number;
}

export interface MaturityWiseFooter {
  subtotal: Money;
  savings?: Money;
  loans?: Money;
  totalPortfolio?: Money;
}

export interface MaturityWiseReport {
  entity: string;
  asAtLabel: string;
  title: string;
  subtitle: string;
  scheduleLabel?: string;
  pageNumber: number;
  chartColors?: ChartColorMap;
  rows: MaturityWiseRow[];
  years: MaturityWiseYearGroup[];
  investmentsTotal: Money;
  footer: MaturityWiseFooter;
  couponNoteLines: string[];
  portfolioBreakdown: PortfolioBreakdown;
}
