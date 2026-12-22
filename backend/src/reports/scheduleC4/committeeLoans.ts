export interface MemberLoanBalanceEntry {
  loan_date?: string | Date | null;
  loan_amount?: number | string | null;
  figure_type?: string | null;
}

export interface CommitteeMeetingLoansComparison {
  asAtDate: string;
  asAtAmount: number;
  compareDate: string;
  compareAmount: number;
}

/** Loans to members balance on a committee meeting date, compared with the previous one. */
export function committeeMeetingLoansComparison(
  entries: MemberLoanBalanceEntry[],
  asAtDate: string,
): CommitteeMeetingLoansComparison {
  const day = isoDay(asAtDate);
  if (!day) {
    throw new Error("As at date is required to compare loans to members.");
  }

  const committeeDates = committeeMeetingDates(entries);
  if (!committeeDates.includes(day)) {
    throw new Error(
      `Loans to members on ${displayDay(day)} is not a Committee Meeting Figure.`,
    );
  }

  const previous = [...committeeDates].reverse().find((date) => date < day);
  if (!previous) {
    throw new Error(
      `No earlier Committee Meeting Figure is recorded for loans to members before ${displayDay(day)}.`,
    );
  }

  return {
    asAtDate: day,
    asAtAmount: outstandingAsAt(entries, day),
    compareDate: previous,
    compareAmount: outstandingAsAt(entries, previous),
  };
}

function committeeMeetingDates(entries: MemberLoanBalanceEntry[]): string[] {
  const dates = new Set<string>();
  for (const entry of entries) {
    if (!isCommitteeMeetingFigure(entry.figure_type)) continue;
    const day = isoDay(entry.loan_date);
    if (day) dates.add(day);
  }
  return [...dates].sort();
}

function outstandingAsAt(entries: MemberLoanBalanceEntry[], asAtDate: string): number {
  let total = 0;
  for (const entry of entries) {
    const day = isoDay(entry.loan_date);
    if (!day || day > asAtDate) continue;
    const amount = Number(entry.loan_amount);
    if (Number.isFinite(amount)) total += amount;
  }
  return Math.round(total * 100) / 100;
}

function isCommitteeMeetingFigure(value: string | null | undefined): boolean {
  const key = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return key === "committee_meeting" || key === "committee" || key === "committee_meeting_figure";
}

function isoDay(value: string | Date | null | undefined): string | undefined {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const text = String(value ?? "").trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match?.[1];
}

function displayDay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}
