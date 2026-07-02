import type { Money } from "../../core/money.js";
import type { ScheduleC3Summary } from "../scheduleC3/types.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface MonthMaturitySummaryParams {
  year?: number;
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
}

export interface MonthMaturitySummaryReport {
  entity: string;
  asAtLabel: string;
  year: number;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  chartColors?: ChartColorMap;
  summary: ScheduleC3Summary;
  grandTotal: Money;
}
