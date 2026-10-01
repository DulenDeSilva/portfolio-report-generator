import type { MasterPortfolio } from "../../core/types.js";
import { groupByInstitution } from "../shared/byInstitution.js";
import { isDebentureHolding } from "../shared/classify.js";
import type { ScheduleC6Params, ScheduleC6Report, ScheduleC6Row } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule - B (6)";
const DEFAULT_PAGE = 25;

/**
 * Debentures grouped by institution, sorted by % share ascending.
 * Includes every holding in the Debentures section: Debenture, GSS+ Bond,
 * Blue Bond, Sustainable Bond, and Green Bond.
 */
export function buildScheduleC6(
  master: MasterPortfolio,
  params: ScheduleC6Params = {},
): ScheduleC6Report {
  const debentures = master.holdings.filter((h) => isDebentureHolding(h));
  const breakdown = groupByInstitution(debentures, { sortBy: "share", order: "asc" });

  const rows: ScheduleC6Row[] = breakdown.rows.map((r) => ({
    institution: r.institution,
    amount: r.amount,
    share: r.share,
  }));

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Population of Debentures by Institution wise as at ${master.asAtLabel}`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    chartColors: params.chartColors,
    rows,
    grandTotal: breakdown.total,
  };
}
