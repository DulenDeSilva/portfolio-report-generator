import type { Money } from "../../core/money.js";
import type { ScheduleC3Summary } from "../scheduleC3/types.js";

export interface MonthMaturitySummaryParams {
  year?: number;
  scheduleLabel?: string;
  pageNumber?: number;
}

export interface MonthMaturitySummaryReport {
  entity: string;
  asAtLabel: string;
  year: number;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  summary: ScheduleC3Summary;
  grandTotal: Money;
}
