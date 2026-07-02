import type { MasterPortfolio } from "../../core/types.js";
import { buildPortfolioBreakdown } from "../shared/portfolioBreakdown.js";
import type { PortfolioShareParams, PortfolioShareReport } from "./types.js";

/**
 * Portfolio composition table and bar chart — same summary block appended to
 * the Maturity Date wise report, as a standalone schedule.
 */
export function buildPortfolioShare(
  master: MasterPortfolio,
  params: PortfolioShareParams = {},
): PortfolioShareReport {
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: "Investments as a Percentage from Total Portfolio",
    scheduleLabel: params.scheduleLabel,
    pageNumber: params.pageNumber ?? 0,
    chartColors: params.chartColors,
    breakdown: buildPortfolioBreakdown(master),
  };
}
