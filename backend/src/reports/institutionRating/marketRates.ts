import type { Holding, MasterPortfolio } from "../../core/types.js";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Five months ending at the report date, matching the board movement table. */
const WINDOW = 5;

interface Tenor {
  kind: "years" | "months";
  n: number;
}

interface RateRowSpec {
  product: string;
  tenor: string;
  match: (holding: Holding, tenor: Tenor | undefined) => boolean;
}

const ROWS: RateRowSpec[] = [
  { product: "Fixed Deposit", tenor: "5 Years", match: (h, t) => h.section === "FIXED_DEPOSITS" && sameTenor(t, "years", 5) },
  { product: "Fixed Deposit", tenor: "2 Years", match: (h, t) => h.section === "FIXED_DEPOSITS" && sameTenor(t, "years", 2) },
  { product: "Treasury Bond", tenor: "3 Years", match: (h, t) => isBond(h) && sameTenor(t, "years", 3) },
  { product: "Treasury Bond", tenor: "4 Years", match: (h, t) => isBond(h) && sameTenor(t, "years", 4) },
  { product: "Treasury Bill", tenor: "3 Months", match: (h, t) => isBill(h) && sameTenor(t, "months", 3) },
  { product: "Treasury Bill", tenor: "6 Months", match: (h, t) => isBill(h) && sameTenor(t, "months", 6) },
  { product: "Treasury Bill", tenor: "12 Months", match: (h, t) => isBill(h) && sameTenor(t, "months", 12) },
  { product: "Repo", tenor: "3 Months", match: (h, t) => h.section === "REPOS" && sameTenor(t, "months", 3) },
  { product: "Repo", tenor: "6 Months", match: (h, t) => h.section === "REPOS" && sameTenor(t, "months", 6) },
  { product: "Repo", tenor: "12 Months", match: (h, t) => h.section === "REPOS" && sameTenor(t, "months", 12) },
  { product: "Money Market", tenor: "", match: () => false },
];

export interface MarketRateLine {
  product: string;
  tenor: string;
  /** One entry per month column. "-" when that product and tenor has no deal in the month. */
  cells: string[];
}

export interface MarketRateYearSpan {
  year: number;
  count: number;
}

export interface MarketRateMovement {
  title: string;
  monthLabels: string[];
  yearSpans: MarketRateYearSpan[];
  lines: MarketRateLine[];
}

export function buildMarketRateMovement(master: MasterPortfolio): MarketRateMovement {
  const asAt = resolveAsAt(master);
  const months = monthWindow(asAt);
  const prepared = master.holdings.map((holding) => ({
    holding,
    tenor: tenorOf(holding),
    rate: rateOf(holding),
  }));

  const lines = ROWS.map((row) => ({
    product: row.product,
    tenor: row.tenor,
    cells: months.map((month) => {
      let best: { amount: number; rate: number } | undefined;
      for (const item of prepared) {
        if (item.rate === undefined || !item.holding.startDate) continue;
        if (!row.match(item.holding, item.tenor)) continue;
        const started = item.holding.startDate;
        if (started.getFullYear() !== month.year || started.getMonth() !== month.month) continue;
        const amount = item.holding.amount.toNumber();
        if (!best || amount > best.amount) best = { amount, rate: item.rate };
      }
      return best ? formatRate(best.rate) : "-";
    }),
  }));

  const first = months[0]!;
  const last = months[months.length - 1]!;
  const sameYear = first.year === last.year;
  const title = sameYear
    ? `Movement in market rates for the period ${MONTHS_SHORT[first.month]} - ${MONTHS_SHORT[last.month]} ${last.year}`
    : `Movement in market rates for the period ${MONTHS_SHORT[first.month]} ${first.year} - ${MONTHS_SHORT[last.month]} ${last.year}`;

  const yearSpans: MarketRateYearSpan[] = [];
  for (const month of months) {
    const current = yearSpans[yearSpans.length - 1];
    if (current && current.year === month.year) current.count += 1;
    else yearSpans.push({ year: month.year, count: 1 });
  }

  return {
    title,
    monthLabels: months.map((month) => MONTHS[month.month]!),
    yearSpans,
    lines,
  };
}

function sameTenor(tenor: Tenor | undefined, kind: Tenor["kind"], n: number): boolean {
  return tenor?.kind === kind && tenor.n === n;
}

function isBond(holding: Holding): boolean {
  return holding.section === "TREASURY_BONDS" && tenorOf(holding)?.kind === "years";
}

function isBill(holding: Holding): boolean {
  return holding.section === "TREASURY_BONDS" && tenorOf(holding)?.kind === "months";
}

function rateOf(holding: Holding): number | undefined {
  if (holding.interestRate != null && Number.isFinite(holding.interestRate)) return holding.interestRate;
  if (holding.couponRate == null || !Number.isFinite(holding.couponRate)) return undefined;
  return holding.couponRate <= 1 ? holding.couponRate * 100 : holding.couponRate;
}

function formatRate(rate: number): string {
  return `${rate.toFixed(2)}%`;
}

function tenorOf(holding: Holding): Tenor | undefined {
  return parsePeriod(holding.period) ?? tenorFromDates(holding.startDate, holding.maturityDate);
}

function parsePeriod(period: string | undefined): Tenor | undefined {
  if (!period) return undefined;
  const match = period.trim().match(/^(\d+(?:\.\d+)?)\s*(year|years|yr|yrs|month|months|mon|day|days)$/i);
  if (!match) return undefined;
  const n = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  if (unit.startsWith("y")) return { kind: "years", n: Math.round(n) };
  if (unit.startsWith("d")) return bucketFromDays(n);
  return { kind: "months", n: Math.round(n) };
}

function tenorFromDates(start?: Date, end?: Date): Tenor | undefined {
  if (!start || !end) return undefined;
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  return days > 0 ? bucketFromDays(days) : undefined;
}

/** T-bills are 91 / 182 / 364 days. Longer periods are whole years. */
function bucketFromDays(days: number): Tenor | undefined {
  if (days >= 500) return { kind: "years", n: Math.max(1, Math.round(days / 365)) };
  if (days >= 300) return { kind: "months", n: 12 };
  if (days >= 150) return { kind: "months", n: 6 };
  if (days >= 70) return { kind: "months", n: 3 };
  return undefined;
}

function monthWindow(asAt: Date): { year: number; month: number }[] {
  const months: { year: number; month: number }[] = [];
  for (let offset = WINDOW - 1; offset >= 0; offset--) {
    const date = new Date(asAt.getFullYear(), asAt.getMonth() - offset, 1);
    months.push({ year: date.getFullYear(), month: date.getMonth() });
  }
  return months;
}

function resolveAsAt(master: MasterPortfolio): Date {
  if (master.asAtDate) return master.asAtDate;
  const dotted = master.asAtLabel.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (dotted) return new Date(Number(dotted[3]), Number(dotted[2]) - 1, Number(dotted[1]));
  for (let i = 0; i < MONTHS.length; i++) {
    if (master.asAtLabel.toLowerCase().includes(MONTHS[i]!.toLowerCase())) {
      const year = master.asAtLabel.match(/(20\d{2})/);
      if (year) return new Date(Number(year[1]), i, 1);
    }
  }
  return new Date();
}
