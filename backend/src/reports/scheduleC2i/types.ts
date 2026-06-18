import type { Money } from "../../core/money.js";
import type { C2iTypeCategory } from "../shared/rates.js";

export interface ScheduleC2iParams {
  scheduleLabel?: string;
  pageNumber?: number;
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

export interface ScheduleC2iReport {
  entity: string;
  asAtLabel: string;
  title: string;
  subtitle: string;
  scheduleLabel: string;
  pageNumber: number;
  maturityYears: number[];
  typeSections: C2iTypeSection[];
  rateWise: C2iRateRow[];
  savings: { amount: Money; rateBand: string; byYear: C2iMaturityColumn[] };
  loans: Money;
  loansRate: number;
  loansLabel: string;
  grandTotal: Money;
  columnTotals: C2iMaturityColumn[];
  pieFine: C2iPieSlice[];
  pieGrouped: C2iPieSlice[];
}
