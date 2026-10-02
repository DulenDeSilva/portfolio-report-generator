/** Summary cross-tab column used in Schedule C3 month-wise report. */
export type SummaryCategory = "fixedDeposits" | "repos" | "debentures";

const FD = new Set(["fd"]);
const REPO = new Set(["repo"]);

/**
 * True when the master sheet TYPE OF INVESTMENT is exactly "Debenture".
 * Bond variants in the same section (GSS+ Bond, Blue Bond, Sustainable Bond, Green Bond)
 * are not this type. Report population uses {@link isDebentureHolding}.
 */
export function isDebentureType(type: string): boolean {
  return type.trim().toLowerCase() === "debenture";
}

/** Every holding placed in the Debentures section, including bond variants. */
export function isDebentureHolding(holding: { section: string }): boolean {
  return holding.section === "DEBENTURES";
}

/**
 * Map a raw TYPE OF INVESTMENT label to one of the three summary buckets
 * used in the Schedule C3 cross-tab (Fixed Deposits | Repos | Debentures).
 */
export function classifyForSummary(type: string): SummaryCategory {
  const key = type.trim().toLowerCase();
  if (FD.has(key)) return "fixedDeposits";
  if (REPO.has(key)) return "repos";
  return "debentures";
}
