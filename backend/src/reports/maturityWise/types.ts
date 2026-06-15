import type { Money } from "../../core/money.js";

export interface MaturityWiseParams {
  /** Header label, default "Schedule C3". */
  scheduleLabel?: string;
  /** Annual-report page number footer, default 22. */
  pageNumber?: number;
  /** Override the as-at date label from the master. */
  asAtLabel?: string;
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
}

export interface MaturityWiseYearGroup {
  year: number;
  rows: MaturityWiseRow[];
  subtotal: Money;
}

export interface MaturityWiseFooter {
  /** Sum of all year subtotals (= Total Investments). */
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
  scheduleLabel: string;
  pageNumber: number;
  groups: MaturityWiseYearGroup[];
  footer: MaturityWiseFooter;
}
