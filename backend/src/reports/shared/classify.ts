/** Summary cross-tab column used in Schedule C3 month-wise report. */
export type SummaryCategory = "fixedDeposits" | "repos" | "debentures";

const FD = new Set(["fd"]);
const REPO = new Set(["repo"]);

/**
 * True when the master sheet TYPE OF INVESTMENT is a debenture (not a bond variant).
 * The Debentures *section* also lists Sustainable Bond, Blue Bond, GSS Bond, etc.
 */
export function isDebentureType(type: string): boolean {
  return type.trim().toLowerCase() === "debenture";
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
