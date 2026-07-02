import type { MasterPortfolio } from "../../core/types.js";
import { groupByInstitution } from "../shared/byInstitution.js";
import { isDebentureType } from "../shared/classify.js";
import type { ScheduleC6Params, ScheduleC6Report, ScheduleC6Row } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule - B (6)";
const DEFAULT_PAGE = 25;

/**
 * Debentures grouped by institution, sorted by % share ascending.
 * Only rows whose TYPE OF INVESTMENT is "Debenture" — not Sustainable Bond,
 * Blue Bond, GSS Bond, etc. (those sit in the same sheet section but are separate types).
 */
export function buildScheduleC6(
  master: MasterPortfolio,
  params: ScheduleC6Params = {},
): ScheduleC6Report {
  const debentures = master.holdings.filter((h) => isDebentureType(h.type));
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
