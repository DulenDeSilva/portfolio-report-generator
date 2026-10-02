const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function monthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? String(month);
}

/** Format as DD/MM/YYYY (UTC components — dates are date-only in the master). */
export function formatDate(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

/** Format as DD.MM.YYYY — monthly investment-maturity reports. */
export function formatDateDots(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();
  return `${day}.${month}.${year}`;
}

export function yearOf(d: Date): number {
  return d.getUTCFullYear();
}

export function monthOf(d: Date): number {
  return d.getUTCMonth() + 1;
}

/**
 * Calendar day for date-only values. Master dates are UTC midnight; ITMS dates
 * are local midnight, so a single getUTC* read would shift those by a day.
 */
export function calendarParts(d: Date): { year: number; month: number; day: number } {
  const utcMidnight =
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0;
  if (utcMidnight) {
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

/** True when `date` falls on or before `cutoff`, comparing calendar days. */
export function isOnOrBeforeCalendarDay(date: Date, cutoff: Date): boolean {
  const a = calendarParts(date);
  const b = calendarParts(cutoff);
  if (a.year !== b.year) return a.year < b.year;
  if (a.month !== b.month) return a.month < b.month;
  return a.day <= b.day;
}
