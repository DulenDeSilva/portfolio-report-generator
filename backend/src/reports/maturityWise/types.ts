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

/** A coupon-rate note read from the master (e.g. "14/09/2023" → "31/12/2026" @ rate). */
export interface CouponNote {
  fromText: string;
  toText: string;
  rate?: number;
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
  /** Coupon-rate notes parsed from the uploaded master (may be empty). */
  couponNotes: CouponNote[];
}
