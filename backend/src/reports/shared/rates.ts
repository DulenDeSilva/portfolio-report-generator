import type { Holding } from "../../core/types.js";

/** 0.12 and 12 both become 12. Rates already above 1 are left as percent points. */
export function ratePercentPoints(rate: number): number {
  return rate > 0 && rate <= 1 ? rate * 100 : rate;
}

/** 12 and 0.12 both become 0.12, for an Excel percent format. */
export function rateFraction(rate: number): number {
  return rate > 1 ? rate / 100 : rate;
}

/** Interest rate as a whole-number percent (e.g. 8.05), from INT. or COUPON columns. */
export function effectiveRatePercent(h: Holding): number | undefined {
  let r = h.interestRate;
  if (r === undefined && h.couponRate !== undefined) {
    r = h.couponRate <= 1 ? h.couponRate * 100 : h.couponRate;
  }
  if (r === undefined) return undefined;
  if (r > 0 && r <= 1) return r * 100;
  return r;
}

/** One-percent band label used in Schedule C(2)i, e.g. 8.05 → "8% <= 9%". */
export function rateBandLabel(rate: number): string {
  const floor = Math.floor(rate);
  return `${floor}% <= ${floor + 1}%`;
}

export function rateBandFloor(rate: number): number {
  return Math.floor(rate);
}

/** Investment type bucket for the type-wise Schedule C(2)i table. */
export type C2iTypeCategory = "fixedDeposit" | "debenture" | "treasuryBond";

export function classifyC2iType(h: Holding): C2iTypeCategory | null {
  const t = h.type.trim().toLowerCase();
  if (t === "fd") return "fixedDeposit";
  if (t === "repo") return null;
  if (t === "t/bond" || t.includes("treasury")) return "treasuryBond";
  if (t.includes("debenture") || t.includes("bond")) return "debenture";
  if (h.section === "TREASURY_BONDS") return "treasuryBond";
  if (h.section === "DEBENTURES") return "debenture";
  return "debenture";
}

/** Type-wise FD section in the sample only lists FDs at 20% or above. */
export function inTypeWiseFixedDeposit(h: Holding, rate: number): boolean {
  return h.type.trim().toLowerCase() === "fd" && rate >= 20;
}

/** Coarse rate ranges for the pie chart legend (from the sample workbook). */
export const PIE_RATE_GROUPS: Array<{ label: string; minInclusive: number; maxExclusive: number }> = [
  { label: "5% <= 10%", minInclusive: 5, maxExclusive: 10 },
  { label: "10% <= 14%", minInclusive: 10, maxExclusive: 15 },
  { label: "15% <= 16%", minInclusive: 15, maxExclusive: 17 },
  { label: "26% <= 30%", minInclusive: 26, maxExclusive: 30 },
  { label: "30% <= 31%", minInclusive: 30, maxExclusive: 32 },
];

export function pieGroupLabel(rate: number): string | null {
  const floor = Math.floor(rate);
  for (const g of PIE_RATE_GROUPS) {
    if (floor >= g.minInclusive && floor < g.maxExclusive) return g.label;
  }
  return null;
}
