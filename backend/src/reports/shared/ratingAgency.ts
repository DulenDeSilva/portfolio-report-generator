/** "Fitch Ratings" -> "Fitch", "S&P Global" -> "S&P", for tagging a single rating. */
export function shortAgencyName(agency: string): string {
  return agency.replace(/\s+(Ratings|Global)$/i, "").trim();
}

/**
 * Where the rating agency is printed. One agency across every shown rating goes in the column
 * heading; different agencies are tagged on each rating instead so none is misattributed.
 */
export function resolveRatingAgency(
  entries: Array<{ rating?: string; agency?: string } | undefined>,
): { heading?: string; tagEach: boolean } {
  const agencies = new Set<string>();
  let anyUntagged = false;
  for (const e of entries) {
    if (!e?.rating) continue;
    if (e.agency) agencies.add(e.agency);
    else anyUntagged = true;
  }
  if (agencies.size === 1 && !anyUntagged) return { heading: [...agencies][0], tagEach: false };
  return { tagEach: agencies.size > 0 };
}

export function withAgency(rating: string, agency: string | undefined, tag: boolean): string {
  return tag && agency && rating ? `${rating} (${shortAgencyName(agency)})` : rating;
}

export function headingWithAgency(label: string, agency: string | undefined): string {
  return agency ? `${label} (${agency})` : label;
}
