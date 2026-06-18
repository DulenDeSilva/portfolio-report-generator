import type { Money } from "../../core/money.js";
import type { C2iTypeCategory } from "../shared/rates.js";

/** Per-worksheet page numbers for Schedule C(2)i (print footer). */
export interface C2iPageNumbers {
  sheet1: number;
  calculationSheet: number;
  calculation: number;
  sheet2: number;
  pieChart: number;
}

export interface ScheduleC2iParams {
  scheduleLabel?: string;
  pageNumber?: number;
  pageNumbers?: Partial<C2iPageNumbers>;
  asAtLabel?: string;
}

/** Amount maturing in a single calendar year within one rate band. */
export interface C2iMaturityColumn {
  year: number;
  amount: Money;
}

/** One rate-band row in the rate-wise or type-wise table. */
export interface C2iRateRow {
  rateBand: string;
  rateFloor: number;
  total: Money;
  byYear: C2iMaturityColumn[];
}

export interface C2iTypeSection {
  category: C2iTypeCategory;
  label: string;
  rows: C2iRateRow[];
  subtotal: Money;
  byYear: C2iMaturityColumn[];
}

export interface C2iPieSlice {
  label: string;
  amount: Money;
  share: number;
}

/** One row on the rate-sorted calculation worksheets. */
export interface C2iCalcRow {
  fileNo?: string;
  institution: string;
  type?: string;
  amount: Money;
  interestRate?: number;
  period?: string;
  couponRate?: number;
  startDate?: Date;
  maturityDate?: Date;
  rateBand: string;
  /** Populated on the last holding row of each rate band. */
  bandSubtotal?: Money;
  isLoans?: boolean;
  isSavings?: boolean;
}

export interface ScheduleC2iReport {
  entity: string;
  asAtLabel: string;
  /** Pie / chart title block. */
  title: string;
  /** Sheet1 title: Investment Portfolio as at … */
  portfolioTitle: string;
  /** Sheet1 only — includes type-wise suffix from the sample workbook. */
  sheet1Title: string;
  subtitle: string;
  scheduleLabel: string;
  pageNumber: number;
  pageNumbers: C2iPageNumbers;
  maturityYears: number[];
  typeSections: C2iTypeSection[];
  rateWise: C2iRateRow[];
  /** Rate-wise rows for Sheet2 (savings/loans in 10% band per sample layout). */
  rateWiseDisplay: C2iRateRow[];
  savings: { amount: Money; rateBand: string; displayRateBand: string; byYear: C2iMaturityColumn[] };
  loans: Money;
  loansRate: number;
  loansLabel: string;
  /** Sum of type sections + savings (excludes loans). */
  investmentsSubtotal: Money;
  grandTotal: Money;
  columnTotals: C2iMaturityColumn[];
  /** Fine rate bands for pie (holdings + savings, excludes loans). */
  pieFine: C2iPieSlice[];
  pieGrouped: C2iPieSlice[];
  calculationRows: C2iCalcRow[];
}
