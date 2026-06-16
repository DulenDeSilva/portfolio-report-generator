import type { MasterPortfolio } from "../../core/types.js";
import { groupByInstitution } from "../shared/byInstitution.js";
import type { ScheduleC6Params, ScheduleC6Report } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule C(6)";
const DEFAULT_PAGE = 25;

/**
 * Schedule C6 - "Population of Debentures by Institution wise".
 * Pools every holding in the Debentures section (Debentures, Blue/GSS/
 * Sustainable Bonds) by bank, sorted ascending by amount, with each bank's
 * share of total debentures.
 */
export function buildScheduleC6(
  master: MasterPortfolio,
  params: ScheduleC6Params = {},
): ScheduleC6Report {
  const debentures = master.holdings.filter((h) => h.section === "DEBENTURES");
  const { rows, total } = groupByInstitution(debentures, "asc");
  const asAtLabel = params.asAtLabel ?? master.asAtLabel;

  return {
    entity: master.entity,
    asAtLabel,
    title: `Population of Debentures by Institution wise as at ${asAtLabel}`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    rows,
    grandTotal: total,
  };
}
