import type { PortfolioBreakdown } from "../shared/portfolioBreakdown.js";
import type { ChartColorMap } from "../shared/charts.js";

export interface PortfolioShareParams {
  scheduleLabel?: string;
  pageNumber?: number;
  chartColors?: ChartColorMap;
}

export interface PortfolioShareReport {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel?: string;
  pageNumber: number;
  chartColors?: ChartColorMap;
  breakdown: PortfolioBreakdown;
}
