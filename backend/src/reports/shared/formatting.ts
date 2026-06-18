/** Shared display labels used across report footers and summary rows. */
export const FOOTER_LABELS = {
  savings: "Savings A/C - DFCC BANK",
  loans: "Loans to Members",
  totalPortfolio: "Total Portfolio",
  totalInvestments: "Total Investments",
  subtotal: "Subtotal",
} as const;

/** Format an interest/coupon rate for board reports (always 2 decimal places). */
export function formatRate(rate: number | undefined): string {
  if (rate === undefined) return "";
  return rate.toFixed(2);
}
