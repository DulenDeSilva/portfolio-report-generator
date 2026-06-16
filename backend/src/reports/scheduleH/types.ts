import type { Money } from "../../core/money.js";

export interface SchHRow {
  institution: string;
  amount: Money;
}

/** A commercial block (single subtotal + two percentage bases). */
export interface SchHBlock {
  title: string;
  rows: SchHRow[];
  subtotal: Money;
  /** Share of Total Portfolio (col I). */
  pctPortfolio: number;
  /** Share of Total Investments incl. savings (col J). */
  pctInvestments: number;
}

export interface ScheduleHParams {
  scheduleLabel?: string;
  pageNumber?: number;
  asAtLabel?: string;
  /** Minimum government-institution share required by regulation (default 0.40). */
  minimumGovtLimit?: number;
}

/** A row in the "Investments as a % of Total Portfolio" summary table. */
export interface SchHSummaryRow {
  label: string;
  amount: Money;
  share: number;
}

export interface ScheduleHReport {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  government: {
    treasuryBonds: Money;
    fixedDeposits: SchHRow[];
    repos: SchHRow[];
    subtotal: Money;
    pctPortfolio: number;
    pctInvestments: number;
  };
  commercialFixedDeposits: SchHBlock;
  commercialRepos: SchHBlock;
  commercialDebentures: SchHBlock;
  savings: { amount: Money; pctPortfolio: number; pctInvestments: number };
  /** H29 - Total Investments including Savings. */
  totalInvestments: Money;
  loans: { amount: Money; pctPortfolio: number };
  /** H31 - Total Portfolio. */
  totalPortfolio: Money;
  /** Minimum government-institution share required by regulation (e.g. 0.40). */
  minimumGovtLimit: number;
  /** "Investments as a % of Total Portfolio" summary table + pie data. */
  summary: SchHSummaryRow[];
  /** Pie-chart slices (share of Total Portfolio). */
  chart: { label: string; amount: Money; share: number }[];
}
