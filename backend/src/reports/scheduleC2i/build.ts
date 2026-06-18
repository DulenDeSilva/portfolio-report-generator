import { type Money, money, sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { yearOf } from "../shared/dates.js";
import {
  classifyC2iType,
  effectiveRatePercent,
  inTypeWiseFixedDeposit,
  pieGroupLabel,
  rateBandFloor,
  rateBandLabel,
  type C2iTypeCategory,
} from "../shared/rates.js";
import type {
  C2iCalcRow,
  C2iMaturityColumn,
  C2iPageNumbers,
  C2iPieSlice,
  C2iRateRow,
  C2iTypeSection,
  ScheduleC2iParams,
  ScheduleC2iReport,
} from "./types.js";

const DEFAULT_SCHEDULE = "Schedule - C (2) i";
const DEFAULT_PAGE = 21;
const DISPLAY_SAVINGS_LOANS_RATE = 10;
const DEFAULT_LOANS_RATE = 10;
const SHEET1_SUFFIX = "(Investment Type Wise - Interest Rate Order)";

export function resolveC2iPageNumbers(
  pageNumber: number,
  partial?: Partial<C2iPageNumbers>,
): C2iPageNumbers {
  return {
    sheet1: partial?.sheet1 ?? pageNumber,
    calculationSheet: partial?.calculationSheet ?? pageNumber,
    calculation: partial?.calculation ?? pageNumber,
    sheet2: partial?.sheet2 ?? pageNumber,
    pieChart: partial?.pieChart ?? pageNumber,
  };
}

const TYPE_LABELS: Record<C2iTypeCategory, string> = {
  fixedDeposit: "Fixed Deposit",
  debenture: "Debentures",
  treasuryBond: "Treasury Bonds",
};

interface LineItem {
  holding: Holding;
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

  const rateWise = buildRateRows(lines, maturityYears);
  const savingsAmount = master.summary.savings ?? money(0);
  const savingsRate = resolveSavingsRate(master);
  const savingsByYear = buildSavingsByYear(savingsAmount, asAtYear, maturityYears);

  const loans = master.summary.loans ?? money(0);
  const loansRate = resolveLoansRate(master);

  const rateWiseDisplay = buildRateWiseDisplay(
    rateWise,
    savingsAmount,
    savingsByYear,
    loans,
    maturityYears,
  );

  const typeSections = buildTypeSections(lines, maturityYears);
  const investmentsSubtotal = sum([
    ...typeSections.map((s) => s.subtotal),
    savingsAmount,
  ]);

  const columnTotals = sumByYear([
    ...typeSections.flatMap((s) => s.byYear),
    ...savingsByYear,
  ]);

  const grandTotal = master.summary.totalPortfolio ?? investmentsSubtotal.plus(loans);

  const pieFine = buildPieSlices(
    rateWise,
    savingsAmount,
    savingsRate,
    loans,
    loansRate,
  );
  const pieGrouped = buildGroupedPie(pieFine);

  const calculationRows = buildCalculationRows(master, lines, savingsAmount, savingsRate, loans, loansRate);
  const pageNumber = params.pageNumber ?? DEFAULT_PAGE;
  const portfolioTitle = `Investment Portfolio as at ${asAtLabel}`;

  return {
    entity: master.entity,
    asAtLabel,
    title: `Total Investments as at ${asAtLabel}`,
    portfolioTitle,
    sheet1Title: `${portfolioTitle} ${SHEET1_SUFFIX}`,
    subtitle: "Rate Wise",
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber,
    pageNumbers: resolveC2iPageNumbers(pageNumber, params.pageNumbers),
    maturityYears,
    typeSections,
    rateWise,
    rateWiseDisplay,
    savings: {
      amount: savingsAmount,
      rateBand: rateBandLabel(savingsRate),
      displayRateBand: rateBandLabel(DISPLAY_SAVINGS_LOANS_RATE),
      byYear: savingsByYear,
    },
    loans,
    loansRate,
    loansLabel: "Long term investment",
    investmentsSubtotal,
    grandTotal,
    columnTotals,
    pieFine,
    pieGrouped,
    calculationRows,
  };
}

function collectHoldingLines(master: MasterPortfolio): LineItem[] {
  const lines: LineItem[] = [];
  for (const h of master.holdings) {
    const rate = effectiveRatePercent(h);
    if (rate === undefined) continue;
    lines.push({
      holding: h,
      amount: h.amount,
      rate,
      maturityYear: h.maturityDate ? yearOf(h.maturityDate) : undefined,
      typeCategory: classifyC2iType(h),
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
    .map(([floor, items]) => ({
      rateBand: rateBandLabel(items[0].rate),
      rateFloor: floor,
      total: sum(items.map((i) => i.amount)),
      byYear: sumLinesByYear(items, maturityYears),
    }));
}

function buildRateWiseDisplay(
  rateWise: C2iRateRow[],
  savings: Money,
  savingsByYear: C2iMaturityColumn[],
  loans: Money,
  maturityYears: number[],
): C2iRateRow[] {
  const rows = rateWise.map((r) => ({
    ...r,
    byYear: r.byYear.map((c) => ({ ...c, amount: money(c.amount) })),
    total: money(r.total),
  }));

  const displayFloor = DISPLAY_SAVINGS_LOANS_RATE;
  let band = rows.find((r) => r.rateFloor === displayFloor);
  if (!band) {
    band = {
      rateBand: rateBandLabel(displayFloor),
      rateFloor: displayFloor,
      total: money(0),
      byYear: maturityYears.map((year) => ({ year, amount: money(0) })),
    };
    rows.push(band);
  }

  if (!savings.isZero()) {
    band.total = band.total.plus(savings);
    for (const col of savingsByYear) {
      if (col.amount.isZero()) continue;
      const cell = band.byYear.find((c) => c.year === col.year);
      if (cell) cell.amount = cell.amount.plus(col.amount);
    }
  }
  if (!loans.isZero()) {
    band.total = band.total.plus(loans);
  }

  return rows.sort((a, b) => a.rateFloor - b.rateFloor);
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
  return row ? effectiveRatePercent(row) ?? 8 : 8;
}

function resolveLoansRate(master: MasterPortfolio): number {
  const row = master.holdings.find((h) => /loans\s+to\s+members/i.test(h.institution));
  return row ? effectiveRatePercent(row) ?? DEFAULT_LOANS_RATE : DEFAULT_LOANS_RATE;
}

function buildSavingsByYear(
  amount: Money,
  asAtYear: number | undefined,
  maturityYears: number[],
): C2iMaturityColumn[] {
  const year = asAtYear ?? maturityYears[0] ?? new Date().getUTCFullYear();
  return maturityYears.map((y) => ({
    year: y,
    amount: y === year ? amount : money(0),
  }));
}

function buildCalculationRows(
  master: MasterPortfolio,
  lines: LineItem[],
  savingsAmount: Money,
  savingsRate: number,
  loans: Money,
  loansRate: number,
): C2iCalcRow[] {
  type Entry = C2iCalcRow & { rate: number };
  const entries: Entry[] = [];

  for (const l of lines) {
    const h = l.holding;
    entries.push({
      fileNo: h.fileNo,
      institution: h.institution,
      type: h.type,
      amount: h.amount,
      interestRate: h.interestRate ?? l.rate,
      period: h.period,
      couponRate: h.couponRate,
      startDate: h.startDate,
      maturityDate: h.maturityDate,
      rateBand: rateBandLabel(l.rate),
      rate: l.rate,
    });
  }

  if (!savingsAmount.isZero()) {
    entries.push({
      fileNo: master.holdings.find((h) => /savings/i.test(h.institution))?.fileNo,
      institution: "Savings A/C - DFCC BANK",
      amount: savingsAmount,
      interestRate: savingsRate,
      rateBand: rateBandLabel(savingsRate),
      rate: savingsRate,
      isSavings: true,
    });
  }

  entries.sort((a, b) => a.rate - b.rate || a.institution.localeCompare(b.institution));

  const rows: C2iCalcRow[] = [];
  let bandTotal = money(0);
  let currentFloor = -1;

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const floor = rateBandFloor(e.rate);
    if (floor !== currentFloor && currentFloor >= 0) {
      rows[rows.length - 1].bandSubtotal = bandTotal;
      bandTotal = money(0);
    }
    currentFloor = floor;
    bandTotal = bandTotal.plus(e.amount);
    const { rate: _r, ...row } = e;
    rows.push(row);
  }
  if (rows.length) rows[rows.length - 1].bandSubtotal = bandTotal;

  if (!loans.isZero()) {
    rows.push({
      institution: "Loans to Members",
      amount: loans,
      interestRate: loansRate,
      rateBand: rateBandLabel(loansRate),
      isLoans: true,
      bandSubtotal: loans,
    });
  }

  return rows;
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

function buildPieSlices(
  rateWise: C2iRateRow[],
  savings: Money,
  savingsRate: number,
  loans: Money,
  loansRate: number,
): C2iPieSlice[] {
  const map = new Map<string, Money>();
  for (const row of rateWise) {
    map.set(row.rateBand, (map.get(row.rateBand) ?? money(0)).plus(row.total));
  }
  if (!savings.isZero()) {
    const band = rateBandLabel(savingsRate);
    map.set(band, (map.get(band) ?? money(0)).plus(savings));
  }
  if (!loans.isZero()) {
    const band = rateBandLabel(loansRate);
    map.set(band, (map.get(band) ?? money(0)).plus(loans));
  }

  const total = sum([...map.values()]);
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([label, amount]) => ({
      label,
      amount,
      share: total.isZero() ? 0 : amount.div(total).toNumber(),
    }));
}

function buildGroupedPie(fine: C2iPieSlice[]): C2iPieSlice[] {
  const map = new Map<string, Money>();
  for (const slice of fine) {
    const floor = Number(slice.label.split("%")[0]);
    const group = pieGroupLabel(floor) ?? slice.label;
    map.set(group, (map.get(group) ?? money(0)).plus(slice.amount));
  }
  const total = sum([...map.values()]);
  return [...map.entries()].map(([label, amount]) => ({
    label,
    amount,
    share: total.isZero() ? 0 : amount.div(total).toNumber(),
  }));
}
