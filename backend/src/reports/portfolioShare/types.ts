import type { PortfolioBreakdown } from "../shared/portfolioBreakdown.js";

export interface PortfolioShareParams {
  scheduleLabel?: string;
  pageNumber?: number;
}

export interface PortfolioShareReport {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel?: string;
  pageNumber: number;
  breakdown: PortfolioBreakdown;
}
