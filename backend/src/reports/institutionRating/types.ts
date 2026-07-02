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

export type InstitutionRatingRowKind = "bank" | "governmentSecurities" | "loansToMembers";

export interface InstitutionRatingRow {
  institution: string;
  kind: InstitutionRatingRowKind;
  currentRating?: string;
  agreedRating: string;
  fixedDeposit: Money;
  debenture: Money;
  repo: Money;
  treasuryBond: Money;
  moneyMarket: Money;
  loansToMembers: Money;
  total: Money;
  /** Share of total portfolio (0..1). */
  share: number;
}

export interface InstitutionRatingColumnTotals {
  fixedDeposit: Money;
  debenture: Money;
  repo: Money;
  treasuryBond: Money;
  moneyMarket: Money;
  loansToMembers: Money;
  total: Money;
}

export interface InstitutionRatingTypeShares {
  fixedDeposit: number;
  debenture: number;
  repo: number;
  treasuryBond: number;
  moneyMarket: number;
  loansToMembers: number;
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
  totalPortfolio: Money;
  chartColors?: ChartColorMap;
}
