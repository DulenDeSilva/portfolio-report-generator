import { buildScheduleC3, resolvePortfolioYear } from "../scheduleC3/build.js";
import type { MasterPortfolio } from "../../core/types.js";
import { monthSummaryTypeLabel } from "./labels.js";
import type { MonthMaturitySummaryParams, MonthMaturitySummaryReport } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule B (3) i";

export function buildMonthMaturitySummary(
  master: MasterPortfolio,
  params: MonthMaturitySummaryParams = {},
): MonthMaturitySummaryReport {
  const year = params.year ?? resolvePortfolioYear(master);
  const scheduleLabel = params.scheduleLabel ?? DEFAULT_SCHEDULE;
  const c3 = buildScheduleC3(master, {
    year,
    scheduleLabel,
    pageNumber: params.pageNumber,
  });

  const summary = {
    ...c3.summary,
    types: c3.summary.types.map((t) => ({
      ...t,
      label: monthSummaryTypeLabel(t.type),
    })),
  };

  return {
    entity: c3.entity,
    asAtLabel: c3.asAtLabel,
    year: c3.year,
    title: `Investments to be matured in ${year} (Month wise)`,
    scheduleLabel,
    pageNumber: params.pageNumber ?? 0,
    chartColors: params.chartColors,
    summary,
    grandTotal: c3.grandTotal,
  };
}
