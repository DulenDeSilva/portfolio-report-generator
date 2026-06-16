/**
 * Institution normalization + government/commercial classification.
 *
 * The master sheet writes the same bank several different ways ("NSB",
 * "NDB  (NDB)", "HNB   (HNB)", "HNB Securities"), so we map every variant to a
 * single canonical display name. The `government` flag drives the
 * Government-vs-Commercial split in Schedule H (applies to Fixed Deposits and
 * Repos; Treasury Bonds are always Government and Debentures always Commercial,
 * decided by section rather than by bank).
 */
export interface InstitutionInfo {
  /** Canonical display name. */
  name: string;
  /** Whether this is a government bank (for FD / Repo classification). */
  government: boolean;
}

interface Rule {
  test: RegExp;
  name: string;
  government: boolean;
}

// Order matters only where patterns could overlap; the keywords here are
// mutually exclusive so any order is safe.
const RULES: Rule[] = [
  { test: /ceylon/i, name: "Bank of Ceylon", government: true },
  { test: /(national\s+savings|\bnsb\b)/i, name: "National Savings Bank", government: true },
  { test: /people/i, name: "People's Bank", government: true },
  { test: /dfcc/i, name: "DFCC Bank", government: false },
  { test: /(national\s+development|\bndb\b)/i, name: "National Development Bank", government: false },
  { test: /(hatton|\bhnb\b)/i, name: "Hatton National Bank", government: false },
  { test: /seylan/i, name: "Seylan Bank", government: false },
  { test: /sampath/i, name: "Sampath Bank", government: false },
  { test: /commercial/i, name: "Commercial Bank", government: false },
];

export function classifyInstitution(raw: string): InstitutionInfo {
  const s = (raw ?? "").trim();
  for (const r of RULES) {
    if (r.test.test(s)) return { name: r.name, government: r.government };
  }
  // Unknown bank: keep the cleaned-up label, default to commercial.
  return { name: s.replace(/\s+/g, " "), government: false };
}

/** Canonical display name only. */
export function institutionName(raw: string): string {
  return classifyInstitution(raw).name;
}

export function isGovernmentBank(raw: string): boolean {
  return classifyInstitution(raw).government;
}
