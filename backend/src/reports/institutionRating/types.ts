import type { Money } from "../../core/money.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface InstitutionCurrentRatings {
  [institution: string]: { current?: string };
}

export interface InstitutionRatingParams {
  scheduleLabel?: string;
  pageNumber?: number;
  agreedRatingLabel?: string;
  ratings?: InstitutionCurrentRatings;
  chartColors?: ChartColorMap;
}

export interface InstitutionRatingRow {
  institution: string;
  currentRating?: string;
  agreedRating: string;
  fixedDeposit: Money;
  debenture: Money;
  repo: Money;
  moneyMarket: Money;
  total: Money;
  /** Share of total institution investments (0..1). */
  share: number;
}

export interface InstitutionRatingColumnTotals {
  fixedDeposit: Money;
  debenture: Money;
  repo: Money;
  moneyMarket: Money;
  total: Money;
}

export interface InstitutionRatingTypeShares {
  fixedDeposit: number;
  debenture: number;
  repo: number;
  moneyMarket: number;
}

export interface InstitutionRatingReport {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  agreedRatingLabel: string;
  rows: InstitutionRatingRow[];
  columnTotals: InstitutionRatingColumnTotals;
  typeShares: InstitutionRatingTypeShares;
  /** Sum of all institution investment rows (excludes gsec and loans). */
  institutionTotal: Money;
  chartColors?: ChartColorMap;
}
