/** Board-report column titles for common TYPE OF INVESTMENT labels. */
const SUMMARY_TYPE_LABELS: Record<string, string> = {
  FD: "Fixed Deposits",
  Repo: "Repos",
  Debenture: "Debentures",
  "T/Bond": "T/Bond",
  "T-Bill": "T-Bill",
};

/** Preferred column order when multiple types appear in the Summary. */
const SUMMARY_TYPE_ORDER = ["FD", "Repo", "Debenture", "T/Bond", "T-Bill"];

export function summaryTypeLabel(type: string): string {
  return SUMMARY_TYPE_LABELS[type] ?? type;
}

export function sortSummaryTypes(types: string[]): string[] {
  return [...types].sort((a, b) => {
    const ia = SUMMARY_TYPE_ORDER.indexOf(a);
    const ib = SUMMARY_TYPE_ORDER.indexOf(b);
    const ra = ia === -1 ? SUMMARY_TYPE_ORDER.length : ia;
    const rb = ib === -1 ? SUMMARY_TYPE_ORDER.length : ib;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });
}
