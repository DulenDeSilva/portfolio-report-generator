import type { Holding, MasterPortfolio } from "../../core/types.js";
import { money, wholeRupees } from "../../core/money.js";
import { ratePercentPoints } from "../shared/rates.js";
import type { RatewiseBand, RatewiseGroup, RatewiseParams, RatewiseReport } from "./types.js";

/** Savings account is placed in the 8% band. Loans to members are placed in the 10% band. */
const SAVINGS_RATE = 8;
const LOANS_RATE = 10;

/** 30% and above is one open band, as on the board rate-wise sheet. */
const OPEN_FROM = 30;

/** Wider groups printed beside the one-percent bands. Upper bound is exclusive, except 30% and above. */
const SHARE_GROUPS: { label: string; min: number; max: number }[] = [
  { label: "5% <= 10%", min: 5, max: 10 },
  { label: "10% <= 14%", min: 10, max: 14 },
  { label: "15% <= 16%", min: 15, max: 16 },
  { label: "26% <= 30%", min: 26, max: 30 },
  { label: "30% <=", min: OPEN_FROM, max: Number.POSITIVE_INFINITY },
];

/**
 * Phase 1 — one-percent yield bands.
 * Phase 2 — the wider share groups from the board sheet.
 * The bar chart is drawn from the same bands.
 */
export function buildRatewise(master: MasterPortfolio, params: RatewiseParams = {}): RatewiseReport {
  const totals = new Map<number, number>();
  let unratedCount = 0;

  for (const holding of master.holdings) {
    const rate = holdingRatePercent(holding);
    if (rate === undefined) {
      unratedCount += 1;
      continue;
    }
    const floor = bandFloor(rate);
    totals.set(floor, (totals.get(floor) ?? 0) + wholeRupees(holding.amount));
  }

  addBalance(totals, SAVINGS_RATE, params.savings);
  addBalance(totals, LOANS_RATE, params.loans);

  const bands = [...totals.entries()]
    .filter(([, amount]) => amount !== 0)
    .sort((a, b) => a[0] - b[0])
    .map(([floor, amount]) => ({
      floor,
      label: bandLabel(floor),
      chartLabel: floor >= OPEN_FROM ? "30%<=" : `${floor}-${floor + 1}`,
      amount,
    }));

  const grandTotal = bands.reduce((sum, band) => sum + band.amount, 0);

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Total Investments as at ${master.asAtLabel} - Rate wise`,
    scheduleLabel: params.scheduleLabel,
    pageNumber: params.pageNumber ?? 0,
    chartColors: params.chartColors,
    bands,
    groups: shareGroups(bands, grandTotal),
    grandTotal,
    unratedCount,
  };
}

/**
 * Rate in percent points. T/Bonds use the coupon rate (falling back to yield if there is none);
 * every other holding uses its yield / interest rate.
 */
export function holdingRatePercent(holding: Holding): number | undefined {
  const preferred = holding.section === "TREASURY_BONDS" ? holding.couponRate : holding.interestRate;
  const fallback = holding.section === "TREASURY_BONDS" ? holding.interestRate : undefined;
  const raw = [preferred, fallback].find((r) => r !== undefined && Number.isFinite(r));
  if (raw === undefined) return undefined;
  const rate = ratePercentPoints(raw);
  return rate >= 0 ? rate : undefined;
}

function addBalance(totals: Map<number, number>, rate: number, amount: number | undefined): void {
  if (amount === undefined || !Number.isFinite(amount) || amount === 0) return;
  const floor = bandFloor(rate);
  totals.set(floor, (totals.get(floor) ?? 0) + wholeRupees(money(amount)));
}

/** Amounts typed on the rate-wise form. Blank means zero. */
export function ratewiseBalancesFromBody(body: { savings?: unknown; loans?: unknown }): {
  savings: number;
  loans: number;
} {
  return {
    savings: parseNonNegativeAmount(body.savings, "Savings account balance"),
    loans: parseNonNegativeAmount(body.loans, "Loans to members"),
  };
}

function parseNonNegativeAmount(raw: unknown, field: string): number {
  if (raw === undefined || raw === null || String(raw).trim() === "") return 0;
  const n = Number(String(raw).replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${field} must be a non-negative number.`);
  }
  return n;
}

function bandFloor(rate: number): number {
  if (rate >= OPEN_FROM) return OPEN_FROM;
  return Math.floor(rate);
}

function bandLabel(floor: number): string {
  if (floor >= OPEN_FROM) return "30% <=";
  return `${floor}% <= ${floor + 1}%`;
}

/** Board interval a one-percent band belongs to. Bands outside those intervals stand alone. */
export function ratewiseBandGroupKey(floor: number): string {
  for (const group of SHARE_GROUPS) {
    if (inGroup(floor, group.min, group.max)) return group.label;
  }
  return bandLabel(floor);
}

function shareGroups(bands: RatewiseBand[], grandTotal: number): RatewiseGroup[] {
  const groups: RatewiseGroup[] = [];
  const claimed = new Set<number>();

  for (const group of SHARE_GROUPS) {
    const amount = bands
      .filter((band) => inGroup(band.floor, group.min, group.max))
      .reduce((sum, band) => sum + band.amount, 0);
    for (const band of bands) {
      if (inGroup(band.floor, group.min, group.max)) claimed.add(band.floor);
    }
    if (amount !== 0) groups.push({ label: group.label, amount, share: shareOf(amount, grandTotal) });
  }

  for (const band of bands) {
    if (claimed.has(band.floor)) continue;
    groups.push({ label: band.label, amount: band.amount, share: shareOf(band.amount, grandTotal) });
  }

  return groups.sort((a, b) => groupOrder(a.label) - groupOrder(b.label));
}

export function ratewisePreviewBody(report: RatewiseReport) {
  return {
    entity: report.entity,
    asAtLabel: report.asAtLabel,
    title: report.title,
    scheduleLabel: report.scheduleLabel ?? "",
    ratewise: true as const,
    grandTotal: report.grandTotal.toFixed(2),
    unratedCount: report.unratedCount,
    chartSegments: report.bands.map((band) => band.chartLabel),
    bands: report.bands.map((band) => ({ label: band.label, amount: band.amount.toFixed(2) })),
    groups: report.groups.map((group) => ({
      label: group.label,
      amount: group.amount.toFixed(2),
      share: group.share.toFixed(6),
    })),
  };
}

function inGroup(floor: number, min: number, max: number): boolean {
  if (max === Number.POSITIVE_INFINITY) return floor >= min;
  return floor >= min && floor < max;
}

function shareOf(amount: number, total: number): number {
  return total > 0 ? amount / total : 0;
}

function groupOrder(label: string): number {
  const match = label.match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}
