import type { ChartColorMap } from "../shared/charts.js";

export interface RatewiseBand {
  floor: number;
  /** Table label, e.g. "8% <= 9%" or "30% <=". */
  label: string;
  /** Short axis label, e.g. "8-9". */
  chartLabel: string;
  amount: number;
}

export interface RatewiseGroup {
  label: string;
  amount: number;
  /** Share of the grand total, from 0 to 1. */
  share: number;
}

export interface RatewiseParams {
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
  /** Savings account balance. Counted in the 8% band. */
  savings?: number;
  /** Loans to members. Counted in the 10% band. */
  loans?: number;
}

export interface RatewiseReport {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel?: string;
  pageNumber: number;
  chartColors?: ChartColorMap;
  bands: RatewiseBand[];
  groups: RatewiseGroup[];
  grandTotal: number;
  /** Holdings skipped because they have no yield / interest rate. */
  unratedCount: number;
}
