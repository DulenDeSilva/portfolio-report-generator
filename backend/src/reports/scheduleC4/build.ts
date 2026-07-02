import { money, sum } from "../../core/money.js";
import type { MasterPortfolio } from "../../core/types.js";
import { yearOf } from "../shared/dates.js";
import type { ScheduleC4Params, ScheduleC4Report, ScheduleC4YearRow } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule - B (4)";
const DEFAULT_PAGE = 23;

/** Total investments grouped by maturity year, with portfolio footer totals. */
export function buildScheduleC4(
  master: MasterPortfolio,
  params: ScheduleC4Params = {},
): ScheduleC4Report {
  const map = new Map<number, ReturnType<typeof money>>();
  for (const h of master.holdings) {
    if (!h.maturityDate) continue;
    const y = yearOf(h.maturityDate);
    map.set(y, (map.get(y) ?? money(0)).plus(h.amount));
  }

  const years: ScheduleC4YearRow[] = [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, amount]) => ({ year, amount }));

  const totalMaturities = sum(years.map((y) => y.amount));

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Total Investments as at ${master.asAtLabel} - Period wise`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    chartColors: params.chartColors,
    years,
    totalMaturities,
    savings: master.summary.savings,
    loans: master.summary.loans,
    totalPortfolio: master.summary.totalPortfolio,
  };
}
