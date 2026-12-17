import type { Money } from "../../core/money.js";
import type { ChartColorMap } from "../shared/charts.js";
import type { MarketRateMovement } from "./marketRates.js";

export interface InstitutionCurrentRatings {
  [institution: string]: { current?: string; agency?: string };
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
  treasuryBond: Money;
  moneyMarket: Money;
  loansToMembers: Money;
  total: Money;
  /** Share of the full investment portfolio, including government securities and loans (0..1). */
  share: number;
  /** Banks take a current rating. Government securities and loans do not. */
  rateable: boolean;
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
  /** Set when one agency rated every shown institution; printed in the rating column heading. */
  ratingAgency?: string;
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  agreedRatingLabel: string;
  rows: InstitutionRatingRow[];
  columnTotals: InstitutionRatingColumnTotals;
  typeShares: InstitutionRatingTypeShares;
  /** Grand total of every row, including government securities and loans to members. */
  institutionTotal: Money;
  marketRates: MarketRateMovement;
  chartColors?: ChartColorMap;
}
