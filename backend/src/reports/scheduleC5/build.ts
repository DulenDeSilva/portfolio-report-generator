import type { MasterPortfolio } from "../../core/types.js";
import { resolveRatingAgency, withAgency } from "../shared/ratingAgency.js";
import { groupByInstitution } from "../shared/byInstitution.js";
import type { InstitutionRatings, ScheduleC5Params, ScheduleC5Report, ScheduleC5Row } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule C(5)";
const DEFAULT_PAGE = 24;

/**
 * Fixed Deposits grouped by institution, sorted by % share ascending.
 * Credit ratings are optional user inputs merged by institution name.
 */
export function buildScheduleC5(
  master: MasterPortfolio,
  params: ScheduleC5Params = {},
): ScheduleC5Report {
  const fds = master.holdings.filter((h) => h.section === "FIXED_DEPOSITS");
  const breakdown = groupByInstitution(fds, { sortBy: "share", order: "asc" });
  const ratings: InstitutionRatings = params.ratings ?? {};

  const agencyUse = resolveRatingAgency(
    breakdown.rows.map((r) => {
      const entry = ratings[r.institution];
      const shown = entry?.period1?.trim() || entry?.period2?.trim();
      return { rating: shown || undefined, agency: entry?.agency?.trim() || undefined };
    }),
  );

  const rows: ScheduleC5Row[] = breakdown.rows.map((r) => {
    const entry = ratings[r.institution];
    const tag = (value: string | undefined) => {
      const v = value?.trim();
      return v ? withAgency(v, entry?.agency?.trim(), agencyUse.tagEach) : undefined;
    };
    return {
      institution: r.institution,
      amount: r.amount,
      share: r.share,
      ratingPeriod1: tag(entry?.period1),
      ratingPeriod2: tag(entry?.period2),
    };
  });

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Population of Fixed Deposits by Institution wise - ${master.asAtLabel}`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    ratingPeriod1Label: params.ratingPeriod1Label?.trim() ?? "",
    ratingPeriod2Label: params.ratingPeriod2Label?.trim() ?? "",
    ratingAgency: agencyUse.heading,
    chartColors: params.chartColors,
    rows,
    grandTotal: breakdown.total,
  };
}
