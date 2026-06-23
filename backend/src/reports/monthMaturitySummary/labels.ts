import { summaryTypeLabel } from "../scheduleC3/summaryLabels.js";

/** Column headers for the month × type summary table (board sample). */
const MONTH_SUMMARY_LABELS: Record<string, string> = {
  FD: "Fixed Deposits",
  Repo: "Repos",
  Debenture: "Debentures",
  "T/Bond": "Treasury Bonds",
  "T-Bill": "Treasury Bonds",
};

export function monthSummaryTypeLabel(type: string): string {
  return MONTH_SUMMARY_LABELS[type] ?? summaryTypeLabel(type);
}

export function monthSummaryColumnHeader(label: string): string {
  return `${label} Rs.`;
}
