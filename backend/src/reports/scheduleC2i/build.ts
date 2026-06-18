import { type Money, money, sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { yearOf } from "../shared/dates.js";
import {
  PIE_RATE_GROUPS,
  classifyC2iType,
  effectiveRatePercent,
  inTypeWiseFixedDeposit,
  pieGroupLabel,
  rateBandFloor,
  rateBandLabel,
  type C2iTypeCategory,
} from "../shared/rates.js";
import type {
  C2iMaturityColumn,
  C2iPieSlice,
  C2iRateRow,
  C2iTypeSection,
  ScheduleC2iParams,
  ScheduleC2iReport,
} from "./types.js";

const DEFAULT_SCHEDULE = "Schedule - C (2) i";
const DEFAULT_PAGE = 21;
const DEFAULT_LOANS_RATE = 10;

const TYPE_LABELS: Record<C2iTypeCategory, string> = {
  fixedDeposit: "Fixed Deposit",
  debenture: "Debentures",
  treasuryBond: "Treasury Bonds",
};

interface LineItem {
  amount: Money;
  rate: number;
  maturityYear?: number;
  typeCategory: C2iTypeCategory | null;
  typeWiseFd: boolean;
}

export function buildScheduleC2i(
  master: MasterPortfolio,
  params: ScheduleC2iParams = {},
): ScheduleC2iReport {
  const asAtLabel = params.asAtLabel ?? master.asAtLabel;
  const asAtYear = master.asAtDate ? yearOf(master.asAtDate) : undefined;

  const lines = collectHoldingLines(master);
  const maturityYears = collectMaturityYears(lines, asAtYear);

  let rateWise = buildRateRows(lines, maturityYears);
  const savingsAmount = master.summary.savings ?? money(0);
  const savingsRate = resolveSavingsRate(master);
  if (!savingsAmount.isZero()) {
    rateWise = addToRateBand(rateWise, savingsRate, savingsAmount, asAtYear, maturityYears);
  }

  const loans = master.summary.loans ?? money(0);
  const loansRate = resolveLoansRate(master);
  if (!loans.isZero()) {
    rateWise = addToRateBandTotalOnly(rateWise, loansRate, loans, maturityYears);
  }

  const typeSections = buildTypeSections(lines, maturityYears);
  const savings = buildSavingsRow(savingsAmount, savingsRate, asAtYear, maturityYears);

  const columnTotals = sumByYear(rateWise.flatMap((r) => r.byYear));

  const grandTotal =
    master.summary.totalPortfolio ?? sum(rateWise.map((r) => r.total));

  const pieFine = buildPieSlices(rateWise);
  const pieGrouped = buildGroupedPie(pieFine);

  return {
    entity: master.entity,
    asAtLabel,
    title: `Total Investments as at ${asAtLabel}`,
    subtitle: "Rate Wise",
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    maturityYears,
    typeSections,
    rateWise,
    savings,
    loans,
    loansRate,
    loansLabel: "Long term investment",
    grandTotal,
    columnTotals,
    pieFine,
    pieGrouped,
  };
}

function collectHoldingLines(master: MasterPortfolio): LineItem[] {
  const lines: LineItem[] = [];

  for (const h of master.holdings) {
    const rate = effectiveRatePercent(h);
    if (rate === undefined) continue;
    const cat = classifyC2iType(h);
    lines.push({
      amount: h.amount,
      rate,
      maturityYear: h.maturityDate ? yearOf(h.maturityDate) : undefined,
      typeCategory: cat,
      typeWiseFd: inTypeWiseFixedDeposit(h, rate),
    });
  }

  return lines;
}

function collectMaturityYears(lines: LineItem[], asAtYear?: number): number[] {
  const years = new Set<number>();
  for (const l of lines) {
    if (l.maturityYear !== undefined) years.add(l.maturityYear);
  }
  if (asAtYear !== undefined) years.add(asAtYear);
  return [...years].sort((a, b) => a - b);
}

function buildRateRows(lines: LineItem[], maturityYears: number[]): C2iRateRow[] {
  const byBand = new Map<number, LineItem[]>();
  for (const l of lines) {
    const floor = rateBandFloor(l.rate);
    let bucket = byBand.get(floor);
    if (!bucket) {
      bucket = [];
      byBand.set(floor, bucket);
    }
    bucket.push(l);
  }

  return [...byBand.entries()]
    .sort(([a], [b]) => a - b)
    .map(([floor, items]) => {
      const rate = items[0].rate;
      return {
        rateBand: rateBandLabel(rate),
        rateFloor: floor,
        total: sum(items.map((i) => i.amount)),
        byYear: sumLinesByYear(items, maturityYears),
      };
    });
}

function buildTypeSections(lines: LineItem[], maturityYears: number[]): C2iTypeSection[] {
  const sections: C2iTypeSection[] = [];
  const categories: C2iTypeCategory[] = ["fixedDeposit", "debenture", "treasuryBond"];

  for (const category of categories) {
    const filtered = lines.filter((l) => {
      if (category === "fixedDeposit") return l.typeWiseFd;
      return l.typeCategory === category;
    });
    if (filtered.length === 0) continue;

    const rows = buildRateRows(filtered, maturityYears);
    sections.push({
      category,
      label: TYPE_LABELS[category],
      rows,
      subtotal: sum(rows.map((r) => r.total)),
      byYear: sumByYear(rows.flatMap((r) => r.byYear)),
    });
  }

  return sections;
}

function resolveSavingsRate(master: MasterPortfolio): number {
  const row = master.holdings.find((h) => /savings\s+a\/c/i.test(h.institution));
  const r = row ? effectiveRatePercent(row) : undefined;
  return r ?? 8;
}

function resolveLoansRate(master: MasterPortfolio): number {
  const row = master.holdings.find((h) => /loans\s+to\s+members/i.test(h.institution));
  const r = row ? effectiveRatePercent(row) : undefined;
  return r ?? DEFAULT_LOANS_RATE;
}

function buildSavingsRow(
  amount: Money,
  rate: number,
  asAtYear: number | undefined,
  maturityYears: number[],
): ScheduleC2iReport["savings"] {
  const year = asAtYear ?? maturityYears[0] ?? new Date().getUTCFullYear();
  return {
    amount,
    rateBand: rateBandLabel(rate),
    byYear: amount.isZero()
      ? maturityYears.map((y) => ({ year: y, amount: money(0) }))
      : maturityYears.map((y) => ({ year: y, amount: y === year ? amount : money(0) })),
  };
}

function addToRateBand(
  rows: C2iRateRow[],
  rate: number,
  amount: Money,
  maturityYear: number | undefined,
  maturityYears: number[],
): C2iRateRow[] {
  const floor = rateBandFloor(rate);
  const band = rateBandLabel(rate);
  const existing = rows.find((r) => r.rateFloor === floor);
  if (existing) {
    existing.total = existing.total.plus(amount);
    if (maturityYear !== undefined) {
      const col = existing.byYear.find((c) => c.year === maturityYear);
      if (col) col.amount = col.amount.plus(amount);
    }
    return rows;
  }
  const byYear = maturityYears.map((year) => ({
    year,
    amount: year === maturityYear ? amount : money(0),
  }));
  return [...rows, { rateBand: band, rateFloor: floor, total: amount, byYear }].sort(
    (a, b) => a.rateFloor - b.rateFloor,
  );
}

function addToRateBandTotalOnly(
  rows: C2iRateRow[],
  rate: number,
  amount: Money,
  maturityYears: number[],
): C2iRateRow[] {
  const floor = rateBandFloor(rate);
  const existing = rows.find((r) => r.rateFloor === floor);
  if (existing) {
    existing.total = existing.total.plus(amount);
    return rows;
  }
  return [
    ...rows,
    {
      rateBand: rateBandLabel(rate),
      rateFloor: floor,
      total: amount,
      byYear: maturityYears.map((year) => ({ year, amount: money(0) })),
    },
  ].sort((a, b) => a.rateFloor - b.rateFloor);
}

function sumLinesByYear(lines: LineItem[], maturityYears: number[]): C2iMaturityColumn[] {
  const map = new Map<number, Money>();
  for (const l of lines) {
    if (l.maturityYear === undefined) continue;
    map.set(l.maturityYear, (map.get(l.maturityYear) ?? money(0)).plus(l.amount));
  }
  return maturityYears.map((year) => ({
    year,
    amount: map.get(year) ?? money(0),
  }));
}

function sumByYear(columns: C2iMaturityColumn[]): C2iMaturityColumn[] {
  const map = new Map<number, Money>();
  for (const c of columns) {
    map.set(c.year, (map.get(c.year) ?? money(0)).plus(c.amount));
  }
  return [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, amount]) => ({ year, amount }));
}

function buildPieSlices(rateWise: C2iRateRow[]): C2iPieSlice[] {
  const total = sum(rateWise.map((r) => r.total));
  return rateWise.map((r) => ({
    label: r.rateBand,
    amount: r.total,
    share: total.isZero() ? 0 : r.total.div(total).toNumber(),
  }));
}

function buildGroupedPie(fine: C2iPieSlice[]): C2iPieSlice[] {
  const map = new Map<string, Money>();
  for (const slice of fine) {
    const floor = Number(slice.label.split("%")[0]);
    const group =
      PIE_RATE_GROUPS.find((g) => floor >= g.minInclusive && floor < g.maxExclusive)?.label ??
      slice.label;
    map.set(group, (map.get(group) ?? money(0)).plus(slice.amount));
  }
  const total = sum([...map.values()]);
  return [...map.entries()].map(([label, amount]) => ({
    label,
    amount,
    share: total.isZero() ? 0 : amount.div(total).toNumber(),
  }));
}
