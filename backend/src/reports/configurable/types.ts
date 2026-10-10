import type { Money } from "../../core/money.js";

/** Selectable investment types. Savings and loans are balances, not deals. */
export type ConfigurableTypeId =
  | "FIXED_DEPOSITS"
  | "REPOS"
  | "TREASURY_BONDS"
  | "DEBENTURES"
  | "SAVINGS"
  | "LOANS";

export const CONFIGURABLE_TYPE_LABELS: Record<ConfigurableTypeId, string> = {
  FIXED_DEPOSITS: "Fixed Deposits",
  REPOS: "Repos",
  TREASURY_BONDS: "Treasury Bonds",
  DEBENTURES: "Debentures",
  SAVINGS: "Savings A/C",
  LOANS: "Loans to Members",
};

/** Which date the year / month / day / from-to / maturing-within filters apply to. */
export type ConfigurableDateField = "maturity" | "start";

export type ConfigurableGroupBy = "type" | "institution" | "maturityMonth" | "none";
export type ConfigurableSortBy = "maturity" | "start" | "amount" | "rate" | "institution";

/** Columns the user can show. Amount is always shown, because the totals are of it. */
export type ConfigurableColumnId =
  | "fileNo"
  | "institution"
  | "type"
  | "portfolio"
  | "amount"
  | "rate"
  | "couponRate"
  | "period"
  | "start"
  | "maturity"
  | "rating";

export const CONFIGURABLE_COLUMN_LABELS: Record<ConfigurableColumnId, string> = {
  fileNo: "File No",
  institution: "Name of Institution",
  type: "Type of Investment",
  portfolio: "Portfolio",
  amount: "Amount (Rs.)",
  rate: "Int. Rate (%)",
  couponRate: "Coupon Rate (%)",
  period: "Period",
  start: "Start Date",
  maturity: "Maturity Date",
  rating: "Credit Rating",
};

/** Shown when the user does not pick columns. */
export const DEFAULT_CONFIGURABLE_COLUMNS: ConfigurableColumnId[] = [
  "fileNo",
  "institution",
  "type",
  "amount",
  "rate",
  "period",
  "start",
  "maturity",
];

export interface NumberRange {
  min?: number;
  max?: number;
}

/** What the user picked on the configurable report form. Everything is optional. */
export interface ConfigurableRequest {
  /** Empty means every type that has data. */
  types: ConfigurableTypeId[];
  dateField: ConfigurableDateField;
  year?: number;
  month?: number;
  day?: number;
  /** Inclusive range, ISO `YYYY-MM-DD`. Applied together with year / month / day. */
  from?: string;
  to?: string;
  /** Maturing within N days of the as-at date. Always applies to the maturity date. */
  maturingWithinDays?: number;
  /** Canonical institution names. */
  institutions: string[];
  portfolios: string[];
  /** Exact rating codes, e.g. "AA-". */
  ratings: string[];
  rate: NumberRange;
  amount: NumberRange;
  /** Each group gets a subtotal. Defaults to type. */
  groupBy: ConfigurableGroupBy;
  /** Order inside each group. Defaults to maturity date, earliest first. */
  sortBy: ConfigurableSortBy;
  sortDir: "asc" | "desc";
  /** Columns to print, in print order. Amount is always included. */
  columns: ConfigurableColumnId[];
  showSubtotals: boolean;
  showGrandTotal: boolean;
}

/** One line of the report: a holding, or the savings / loans balance. */
export interface ConfigurableRow {
  kind: ConfigurableTypeId;
  fileNo: string;
  institution: string;
  /** Type label as printed, e.g. "FD", "T/Bond", "Savings A/C". */
  type: string;
  portfolio?: string;
  amount: Money;
  /** Percent points. Savings is 8 and loans are 10. */
  rate?: number;
  couponRate?: number;
  period?: string;
  startDate?: Date;
  maturityDate?: Date;
  /** Current credit rating of the institution, when ITMS has one. */
  rating?: string;
  /** True for the savings and loans balances (no dates, fixed rate). */
  isBalance: boolean;
}

/** Context the filter needs besides the request. */
export interface ConfigurableContext {
  asAtDate: Date;
  /** Credit rating code by canonical institution name. */
  ratingsByInstitution: Map<string, string>;
}
