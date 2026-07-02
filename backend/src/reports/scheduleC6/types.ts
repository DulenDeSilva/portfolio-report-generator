import type { Money } from "../../core/money.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface ScheduleC6Params {
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
}

export interface ScheduleC6Row {
  institution: string;
  amount: Money;
  /** Fraction of total debentures (0..1). */
  share: number;
}

export interface ScheduleC6Report {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  chartColors?: ChartColorMap;
  rows: ScheduleC6Row[];
  grandTotal: Money;
}
