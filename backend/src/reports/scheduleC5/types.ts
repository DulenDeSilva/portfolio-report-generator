import type { Money } from "../../core/money.js";
import type { ChartColorMap } from "../shared/charts.js";

/** Credit ratings keyed by canonical institution name. */
export interface InstitutionRatings {
  [institution: string]: { period1?: string; period2?: string; agency?: string };
}

export interface ScheduleC5Params {
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
  /** User-entered column header for the first rating period. */
  ratingPeriod1Label?: string;
  /** User-entered column header for the second rating period. */
  ratingPeriod2Label?: string;
  ratings?: InstitutionRatings;
}

export interface ScheduleC5Row {
  institution: string;
  amount: Money;
  /** Fraction of total FDs (0..1). */
  share: number;
  ratingPeriod1?: string;
  ratingPeriod2?: string;
}

export interface ScheduleC5Report {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  ratingPeriod1Label: string;
  ratingPeriod2Label: string;
  /** Set when one agency rated every shown institution; printed in the rating column headings. */
  ratingAgency?: string;
  chartColors?: ChartColorMap;
  rows: ScheduleC5Row[];
  grandTotal: Money;
}
