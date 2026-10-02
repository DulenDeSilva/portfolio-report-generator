import { money, sum } from "../../core/money.js";
import type { MasterPortfolio } from "../../core/types.js";
import { yearOf } from "../shared/dates.js";
import type {
  LoansToMembersComparison,
  ScheduleC4Params,
  ScheduleC4Report,
  ScheduleC4YearRow,
} from "./types.js";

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
    loansComparison: buildLoansComparison(master, params),
  };
}

export function scheduleC4LoansParams(body: Record<string, unknown>): Pick<
  ScheduleC4Params,
  "loansAsAtDate" | "loansAsAtAmount" | "loansCompareDate" | "loansCompareAmount"
> {
  return {
    loansAsAtDate: body.loansAsAtDate == null ? undefined : String(body.loansAsAtDate),
    loansAsAtAmount: body.loansAsAtAmount as number | string | undefined,
    loansCompareDate: body.loansCompareDate == null ? undefined : String(body.loansCompareDate),
    loansCompareAmount: body.loansCompareAmount as number | string | undefined,
  };
}

function buildLoansComparison(
  master: MasterPortfolio,
  params: ScheduleC4Params,
): LoansToMembersComparison | undefined {
  const asAtAmount = optionalAmount(params.loansAsAtAmount);
  const compareAmount = optionalAmount(params.loansCompareAmount);
  if (!asAtAmount || !compareAmount) return undefined;

  const diff = asAtAmount.minus(compareAmount);
  return {
    asAtLabel: displayAsAt(params.loansAsAtDate, master),
    asAtAmount,
    compareLabel: formatReportDate(params.loansCompareDate) ?? "",
    compareAmount,
    direction: diff.isNegative() ? "Decrease" : "Increase",
    difference: diff.abs(),
  };
}

function optionalAmount(value: number | string | undefined): ReturnType<typeof money> | undefined {
  if (value === undefined || value === null) return undefined;
  const raw = String(value).replace(/,/g, "").trim();
  if (raw === "") return undefined;
  const amount = money(raw);
  return amount.isFinite() ? amount : undefined;
}

function displayAsAt(raw: string | undefined, master: MasterPortfolio): string {
  const formatted = formatReportDate(raw);
  if (formatted) return formatted;
  if (master.asAtDate) {
    const y = master.asAtDate.getUTCFullYear();
    const m = String(master.asAtDate.getUTCMonth() + 1).padStart(2, "0");
    const d = String(master.asAtDate.getUTCDate()).padStart(2, "0");
    return `${d}.${m}.${y}`;
  }
  return master.asAtLabel;
}

function formatReportDate(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) return `${iso[3]}.${iso[2]}.${iso[1]}`;
  return value;
}
