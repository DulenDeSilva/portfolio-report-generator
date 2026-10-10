import { money } from "../../core/money.js";
import type { Holding, MasterPortfolio, SectionKind } from "../../core/types.js";
import { calendarParts, isOnOrBeforeCalendarDay } from "../shared/dates.js";
import { institutionName } from "../shared/institutions.js";
import { holdingRatePercent } from "../ratewise/build.js";
import type {
  ConfigurableContext,
  ConfigurableRequest,
  ConfigurableRow,
  ConfigurableTypeId,
  NumberRange,
} from "./types.js";

/** Fixed rates used for the balances, as in the Rate wise report. */
export const SAVINGS_RATE = 8;
export const LOANS_RATE = 10;
/** Savings is held at DFCC Bank, as in the Institution Wise Rating report. */
const SAVINGS_INSTITUTION = "DFCC Bank";

const SECTION_TYPE: Record<SectionKind, ConfigurableTypeId> = {
  FIXED_DEPOSITS: "FIXED_DEPOSITS",
  REPOS: "REPOS",
  TREASURY_BONDS: "TREASURY_BONDS",
  DEBENTURES: "DEBENTURES",
};

const TYPE_ORDER: ConfigurableTypeId[] = [
  "FIXED_DEPOSITS",
  "REPOS",
  "TREASURY_BONDS",
  "DEBENTURES",
  "SAVINGS",
  "LOANS",
];

/**
 * Types that have data in this portfolio, in display order. Repos only appear once there is a
 * repo holding. Savings and loans appear when their balance is not zero.
 */
export function availableConfigurableTypes(master: MasterPortfolio): ConfigurableTypeId[] {
  const present = new Set<ConfigurableTypeId>();
  for (const h of master.holdings) present.add(SECTION_TYPE[h.section]);
  if (!(master.summary.savings ?? money(0)).isZero()) present.add("SAVINGS");
  if (!(master.summary.loans ?? money(0)).isZero()) present.add("LOANS");
  return TYPE_ORDER.filter((t) => present.has(t));
}

function holdingRow(h: Holding, ctx: ConfigurableContext): ConfigurableRow {
  const institution = institutionName(h.institution);
  return {
    kind: SECTION_TYPE[h.section],
    fileNo: h.fileNo,
    institution,
    type: h.type,
    portfolio: h.portfolio,
    amount: h.amount,
    rate: holdingRatePercent(h),
    couponRate: h.couponRate,
    period: h.period,
    startDate: h.startDate,
    maturityDate: h.maturityDate,
    rating: ctx.ratingsByInstitution.get(institution),
    isBalance: false,
  };
}

function balanceRows(master: MasterPortfolio, ctx: ConfigurableContext): ConfigurableRow[] {
  const rows: ConfigurableRow[] = [];
  const savings = master.summary.savings ?? money(0);
  if (!savings.isZero()) {
    rows.push({
      kind: "SAVINGS",
      fileNo: "",
      institution: SAVINGS_INSTITUTION,
      type: "Savings A/C",
      amount: savings,
      rate: SAVINGS_RATE,
      rating: ctx.ratingsByInstitution.get(SAVINGS_INSTITUTION),
      isBalance: true,
    });
  }
  const loans = master.summary.loans ?? money(0);
  if (!loans.isZero()) {
    rows.push({
      kind: "LOANS",
      fileNo: "",
      institution: "",
      type: "Loans to Members",
      amount: loans,
      rate: LOANS_RATE,
      isBalance: true,
    });
  }
  return rows;
}

function inRange(value: number | undefined, range: NumberRange): boolean {
  if (range.min === undefined && range.max === undefined) return true;
  if (value === undefined) return false;
  if (range.min !== undefined && value < range.min) return false;
  if (range.max !== undefined && value > range.max) return false;
  return true;
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function hasDateFilter(req: ConfigurableRequest): boolean {
  return (
    req.year !== undefined ||
    req.month !== undefined ||
    req.day !== undefined ||
    req.from !== undefined ||
    req.to !== undefined
  );
}

function matchesDateFilters(
  row: ConfigurableRow,
  req: ConfigurableRequest,
  ctx: ConfigurableContext,
): boolean {
  if (req.maturingWithinDays !== undefined) {
    if (!row.maturityDate) return false;
    const limit = new Date(ctx.asAtDate.getTime());
    limit.setUTCDate(limit.getUTCDate() + req.maturingWithinDays);
    if (!isOnOrBeforeCalendarDay(ctx.asAtDate, row.maturityDate)) return false;
    if (!isOnOrBeforeCalendarDay(row.maturityDate, limit)) return false;
  }

  if (!hasDateFilter(req)) return true;
  const date = req.dateField === "maturity" ? row.maturityDate : row.startDate;
  if (!date) return false;

  const parts = calendarParts(date);
  if (req.year !== undefined && parts.year !== req.year) return false;
  if (req.month !== undefined && parts.month !== req.month) return false;
  if (req.day !== undefined && parts.day !== req.day) return false;
  if (req.from && !isOnOrBeforeCalendarDay(parseIso(req.from), date)) return false;
  if (req.to && !isOnOrBeforeCalendarDay(date, parseIso(req.to))) return false;
  return true;
}

/**
 * Applies the form selections to the portfolio.
 *
 * Savings and loans are balances as at the as-at date, so the date filters (year, month, day,
 * from / to, maturing within) never remove them. Every other filter applies to them: rate with
 * the fixed 8% and 10%, amount, institution (loans have none, so they drop when an institution
 * is chosen), rating (via the institution) and portfolio (they have none).
 */
export function selectConfigurableRows(
  master: MasterPortfolio,
  req: ConfigurableRequest,
  ctx: ConfigurableContext,
): ConfigurableRow[] {
  const all = [...master.holdings.map((h) => holdingRow(h, ctx)), ...balanceRows(master, ctx)];
  const wantedTypes = req.types.length > 0 ? new Set(req.types) : undefined;
  const institutions = new Set(req.institutions.map((i) => institutionName(i)));
  const portfolios = new Set(req.portfolios.map((p) => p.toLowerCase()));
  const ratings = new Set(req.ratings.map((r) => r.toUpperCase()));

  return all.filter((row) => {
    if (wantedTypes && !wantedTypes.has(row.kind)) return false;
    if (institutions.size > 0 && !institutions.has(row.institution)) return false;
    if (portfolios.size > 0 && !(row.portfolio && portfolios.has(row.portfolio.toLowerCase()))) return false;
    if (ratings.size > 0 && !(row.rating && ratings.has(row.rating.toUpperCase()))) return false;
    if (!inRange(row.rate, req.rate)) return false;
    if (!inRange(row.amount.toNumber(), req.amount)) return false;
    if (!row.isBalance && !matchesDateFilters(row, req, ctx)) return false;
    return true;
  });
}
