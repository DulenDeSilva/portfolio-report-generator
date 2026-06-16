import type { MasterPortfolio } from "../../core/types.js";
import { groupByInstitution } from "../shared/byInstitution.js";
import type { ScheduleC5Params, ScheduleC5Report, ScheduleC5Row } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule C(5)";
const DEFAULT_PAGE = 24;

/**
 * Schedule C5 - "Population of Fixed Deposits by Institution wise".
 * Pools the Fixed Deposits section by bank, ascending by amount, with each
 * bank's share of total FDs. Credit ratings (prior + current) are optional
 * external inputs merged in by institution name.
 */
export function buildScheduleC5(
  master: MasterPortfolio,
  params: ScheduleC5Params = {},
): ScheduleC5Report {
  const fds = master.holdings.filter((h) => h.section === "FIXED_DEPOSITS");
  const { rows, total } = groupByInstitution(fds, "asc");
  const ratings = params.ratings ?? {};
  const asAtLabel = params.asAtLabel ?? master.asAtLabel;

  const c5Rows: ScheduleC5Row[] = rows.map((r) => ({
    institution: r.institution,
    amount: r.amount,
    share: r.share,
    priorRating: ratings[r.institution]?.prior,
    currentRating: ratings[r.institution]?.current,
  }));

  return {
    entity: master.entity,
    asAtLabel,
    title: `Population of Fixed Deposits by Institution wise as at ${asAtLabel}`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    priorRatingLabel: params.priorRatingLabel ?? "Prior",
    currentRatingLabel: params.currentRatingLabel ?? "Current",
    rows: c5Rows,
    grandTotal: total,
  };
}
