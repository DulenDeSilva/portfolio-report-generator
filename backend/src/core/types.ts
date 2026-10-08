import type { Money } from "./money.js";

export type SectionKind =
  | "FIXED_DEPOSITS"
  | "REPOS"
  | "DEBENTURES"
  | "TREASURY_BONDS";

export const SECTION_LABELS: Record<SectionKind, string> = {
  FIXED_DEPOSITS: "Fixed Deposits",
  REPOS: "Repos",
  DEBENTURES: "Debentures",
  TREASURY_BONDS: "Treasury Bond",
};

/** One investment holding (a single data row in the master). */
export interface Holding {
  fileNo: string;
  institution: string;
  /** Raw type label from the sheet, e.g. "FD", "Repo", "T/Bond", "Blue Bond". */
  type: string;
  accountOrIsin?: string;
  amount: Money;
  /** ISIN from the dedicated ISIN column (col G), mainly for T/Bonds. */
  isin?: string;
  /** Interest rate as a whole percent (e.g. 7.95). */
  interestRate?: number;
  period?: string;
  /** Coupon rate as a fraction (e.g. 0.12). */
  couponRate?: number;
  startDate?: Date;
  maturityDate?: Date;
  /** ITMS portfolio label (e.g. "CAL T BOND"), when the source has one. */
  portfolio?: string;
  section: SectionKind;
  /** 1-based source row index (for diagnostics). */
  sourceRow: number;
}

/** A standalone institution subtotal row (col F only) captured for reconciliation. */
export interface BlockSubtotal {
  section: SectionKind;
  institution?: string;
  declared: Money;
  sourceRow: number;
}

export interface SectionSummary {
  kind: SectionKind;
  label: string;
  /** From the "Total <section>" row in the sheet. */
  declaredTotal: Money;
  /** Sum of this section's holdings. */
  computedTotal: Money;
  holdings: Holding[];
  sourceRow: number;
}

/** A prior-period snapshot captured from the master's comparison columns. */
export interface ComparisonPeriod {
  /** Raw label, e.g. "as at 31.12.2025". */
  label: string;
  date?: Date;
  totalInvestments?: Money;
  savings?: Money;
  loans?: Money;
  totalPortfolio?: Money;
}

export interface PortfolioSummary {
  totalInvestments?: Money;
  savings?: Money;
  subTotal?: Money;
  loans?: Money;
  totalPortfolio?: Money;
  /** Prior-period comparison snapshots (master cols U, X). Newest first. */
  comparisons: ComparisonPeriod[];
}

export interface CouponRule {
  fromText: string;
  toText: string;
  rate: number;
}

export interface MasterPortfolio {
  entity: string;
  asAtLabel: string;
  asAtDate?: Date;
  sheetName: string;
  holdings: Holding[];
  sections: SectionSummary[];
  blockSubtotals: BlockSubtotal[];
  summary: PortfolioSummary;
  couponRules: CouponRule[];
}
