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
  /** Short label for institution-wise rating reports (e.g. BOC). */
  shortName: string;
}

interface Rule {
  test: RegExp;
  name: string;
  shortName: string;
  government: boolean;
}

// Order matters only where patterns could overlap; the keywords here are
// mutually exclusive so any order is safe.
const RULES: Rule[] = [
  // "Commercial Bank of Ceylon" must not match Bank of Ceylon.
  { test: /commercial/i, name: "Commercial Bank", shortName: "Commercial Bank", government: false },
  { test: /\bceylon\b/i, name: "Bank of Ceylon", shortName: "BOC", government: true },
  { test: /(national\s+savings|\bnsb\b)/i, name: "National Savings Bank", shortName: "NSB", government: true },
  { test: /people/i, name: "People's Bank", shortName: "People's Bank", government: true },
  { test: /dfcc/i, name: "DFCC Bank", shortName: "DFCC Bank", government: false },
  { test: /(national\s+development|\bndb\b)/i, name: "National Development Bank", shortName: "NDB", government: false },
  { test: /(hatton|\bhnb\b)/i, name: "Hatton National Bank", shortName: "HNB", government: false },
  { test: /seylan/i, name: "Seylan Bank", shortName: "Seylan Bank", government: false },
  { test: /sampath/i, name: "Sampath Bank", shortName: "Sampath Bank", government: false },
];

export function classifyInstitution(raw: string): InstitutionInfo {
  const s = (raw ?? "").trim();
  for (const r of RULES) {
    if (r.test.test(s)) {
      return { name: r.name, shortName: r.shortName, government: r.government };
    }
  }
  const name = s.replace(/\s+/g, " ");
  return { name, shortName: name, government: false };
}

/** Canonical display name only. */
export function institutionName(raw: string): string {
  return classifyInstitution(raw).name;
}

/** Short display name for institution-wise reports. */
export function institutionShortName(raw: string): string {
  return classifyInstitution(raw).shortName;
}

export function isGovernmentBank(raw: string): boolean {
  return classifyInstitution(raw).government;
}
