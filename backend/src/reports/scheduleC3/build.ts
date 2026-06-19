import { money, sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { classifyForSummary } from "../shared/classify.js";
import { monthName, monthOf, yearOf } from "../shared/dates.js";
import type {
  ScheduleC3MonthSummary,
  ScheduleC3Params,
  ScheduleC3Report,
  ScheduleC3Row,
  ScheduleC3SummaryTotals,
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

  const eligible = master.holdings
    .filter((h): h is Holding & { maturityDate: Date } => {
      return h.maturityDate !== undefined && yearOf(h.maturityDate) === year;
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
  };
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

function buildMonthSummary(
  rows: ScheduleC3Row[],
  year: number,
): ScheduleC3Report["summary"] {
  const byMonth = new Map<
    number,
    { fixedDeposits: ReturnType<typeof money>; repos: ReturnType<typeof money>; debentures: ReturnType<typeof money> }
  >();

  for (const row of rows) {
    const m = monthOf(row.maturityDate);
    let bucket = byMonth.get(m);
    if (!bucket) {
      bucket = { fixedDeposits: money(0), repos: money(0), debentures: money(0) };
      byMonth.set(m, bucket);
    }
    const cat = classifyForSummary(row.type);
    bucket[cat] = bucket[cat].plus(row.amount);
  }

  const months: ScheduleC3MonthSummary[] = [...byMonth.entries()]
    .sort(([a], [b]) => a - b)
    .map(([month, b]) => {
      const total = b.fixedDeposits.plus(b.repos).plus(b.debentures);
      return {
        month,
        monthName: monthName(month),
        fixedDeposits: b.fixedDeposits,
        repos: b.repos,
        debentures: b.debentures,
        total,
      };
    });

  const totals: ScheduleC3SummaryTotals = {
    fixedDeposits: sum(months.map((m) => m.fixedDeposits)),
    repos: sum(months.map((m) => m.repos)),
    debentures: sum(months.map((m) => m.debentures)),
    total: sum(months.map((m) => m.total)),
  };

  return { year, months, totals };
}
