import type { Money } from "../../core/money.js";

/** Credit ratings are external data, keyed by canonical institution name. */
export interface InstitutionRatings {
  [institution: string]: { prior?: string; current?: string };
}

export interface ScheduleC5Params {
  scheduleLabel?: string;
  pageNumber?: number;
  asAtLabel?: string;
  /** Optional credit ratings (not present in the master file). */
  ratings?: InstitutionRatings;
  priorRatingLabel?: string;
  currentRatingLabel?: string;
}

export interface ScheduleC5Row {
  institution: string;
  amount: Money;
  /** Fraction of total FDs (0..1). */
  share: number;
  priorRating?: string;
  currentRating?: string;
}

export interface ScheduleC5Report {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  priorRatingLabel: string;
  currentRatingLabel: string;
  rows: ScheduleC5Row[];
  grandTotal: Money;
}
