import { money, sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { calendarParts, isOnOrBeforeCalendarDay, monthName, monthOf, yearOf } from "../shared/dates.js";
import { summaryTypeKey, summaryTypeLabel, sortSummaryTypes } from "./summaryLabels.js";
import type {
  ScheduleC3MonthSummary,
  ScheduleC3Params,
  ScheduleC3Report,
  ScheduleC3Row,
  ScheduleC3Summary,
  ScheduleC3SummaryType,
} from "./types.js";

const DEFAULT_SCHEDULE = "Schedule - C (3)";
const DEFAULT_PAGE = 22;

/** Calendar year from the portfolio header (as-at date on the master sheet). */
export function resolvePortfolioYear(master: MasterPortfolio, override?: number): number {
  if (override !== undefined) return override;
  if (master.asAtDate) return yearOf(master.asAtDate);
  const fromLabel = master.asAtLabel.match(/\b(20\d{2})\b/);
  if (fromLabel) return Number(fromLabel[1]);
  throw new Error("Could not determine portfolio year from master header.");
}

export function buildScheduleC3(
  master: MasterPortfolio,
  params: ScheduleC3Params = {},
): ScheduleC3Report {
  const year = resolvePortfolioYear(master, params.year);
  const scheduleLabel = params.scheduleLabel ?? DEFAULT_SCHEDULE;
  const pageNumber = params.pageNumber ?? DEFAULT_PAGE;
  const asAtLabel = params.asAtLabel ?? master.asAtLabel;

  const asAtCutoff = maturityCutoff(master.asAtDate, year);

  const eligible = master.holdings
    .filter((h): h is Holding & { maturityDate: Date } => {
      if (h.maturityDate === undefined) return false;
      if (calendarParts(h.maturityDate).year !== year) return false;
      if (asAtCutoff && isOnOrBeforeCalendarDay(h.maturityDate, asAtCutoff)) return false;
      return true;
    })
    .sort((a, b) => a.maturityDate.getTime() - b.maturityDate.getTime());

  const rows = attachMonthSubtotals(eligible);
  const grandTotal = sum(rows.map((r) => r.amount));
  const summary = buildMonthSummary(rows, year);

  return {
    entity: master.entity,
    asAtLabel,
    year,
    title: `Investments to be matured in ${year} (Month wise)`,
    scheduleLabel,
    pageNumber,
    rows,
    grandTotal,
    summary,
    chartColors: params.chartColors,
  };
}

/** As-at day in the report year. Maturities on or before this day are left out. */
function maturityCutoff(asAt: Date | undefined, year: number): Date | undefined {
  if (!asAt) return undefined;
  const { month, day } = calendarParts(asAt);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1, Math.min(day, lastDay)));
}

function toRow(h: Holding): ScheduleC3Row {
  return {
    fileNo: h.fileNo,
    institution: h.institution,
    type: h.type,
    interestRate: h.interestRate,
    period: h.period,
    maturityDate: h.maturityDate!,
    amount: h.amount,
  };
}

/** Set monthSubtotal on the last row of each maturity-month group. */
function attachMonthSubtotals(holdings: (Holding & { maturityDate: Date })[]): ScheduleC3Row[] {
  if (holdings.length === 0) return [];

  const rows = holdings.map(toRow);
  let groupStart = 0;
  let currentMonth = monthOf(holdings[0].maturityDate);

  for (let i = 1; i <= holdings.length; i++) {
    const atEnd = i === holdings.length;
    const month = atEnd ? -1 : monthOf(holdings[i].maturityDate);
    if (atEnd || month !== currentMonth) {
      const groupAmounts = rows.slice(groupStart, i).map((r) => r.amount);
      rows[i - 1].monthSubtotal = sum(groupAmounts);
      if (!atEnd) {
        groupStart = i;
        currentMonth = month;
      }
    }
  }
  return rows;
}

/** Investment types that mature this year (portfolio section order). */
function collectSummaryTypes(rows: ScheduleC3Row[]): ScheduleC3SummaryType[] {
  const seen = new Set<string>();
  for (const row of rows) seen.add(summaryTypeKey(row.type));
  return sortSummaryTypes([...seen]).map((type) => ({
    type,
    label: summaryTypeLabel(type),
  }));
}

function buildMonthSummary(rows: ScheduleC3Row[], year: number): ScheduleC3Summary {
  const types = collectSummaryTypes(rows);
  const typeKeys = types.map((t) => t.type);

  const byMonth = new Map<number, Record<string, ReturnType<typeof money>>>();

  for (const row of rows) {
    const m = monthOf(row.maturityDate);
    let bucket = byMonth.get(m);
    if (!bucket) {
      bucket = Object.fromEntries(typeKeys.map((k) => [k, money(0)]));
      byMonth.set(m, bucket);
    }
    const key = summaryTypeKey(row.type);
    bucket[key] = bucket[key].plus(row.amount);
  }

  const months: ScheduleC3MonthSummary[] = [...byMonth.entries()]
    .sort(([a], [b]) => a - b)
    .map(([month, amounts]) => {
      const byType = Object.fromEntries(typeKeys.map((k) => [k, amounts[k]]));
      const total = sum(typeKeys.map((k) => amounts[k]));
      return { month, monthName: monthName(month), byType, total };
    });

  const totalsByType = Object.fromEntries(
    typeKeys.map((k) => [k, sum(months.map((m) => m.byType[k]))]),
  ) as Record<string, ReturnType<typeof money>>;

  return {
    year,
    types,
    months,
    totalsByType,
    total: sum(months.map((m) => m.total)),
  };
}
