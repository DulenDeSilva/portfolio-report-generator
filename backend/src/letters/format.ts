import { calendarParts, monthName } from "../reports/shared/dates.js";
import { parseIsoDate } from "../integrations/itmsClient.js";

function ordinal(day: number): string {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/** "31st December 2025" from YYYY-MM-DD or a Date. */
export function formatLetterDateLabel(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? parseIsoDate(isoOrDate) : isoOrDate;
  if (!d) return String(isoOrDate);
  const parts = calendarParts(d);
  return `${ordinal(parts.day)} ${monthName(parts.month)} ${parts.year}`;
}

/** DD/MM/YYYY for investment tables. */
export function formatTableDate(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return "";
  const d = typeof isoOrDate === "string" ? parseIsoDate(isoOrDate) : isoOrDate;
  if (!d) return "";
  const parts = calendarParts(d);
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month).padStart(2, "0")}/${parts.year}`;
}

/** Sample style: 601,251,781/- or 1,027,097,867/34 */
export function formatLetterAmount(value: number): string {
  if (!Number.isFinite(value)) return "";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const whole = Math.floor(abs + 1e-9);
  const cents = Math.round((abs - whole) * 100);
  const wholeFmt = whole.toLocaleString("en-US");
  if (cents === 0) return `${sign}${wholeFmt}/-`;
  return `${sign}${wholeFmt}/${String(cents).padStart(2, "0")}`;
}

/** Account-letter amount, e.g. 23,488,074.34. */
export function formatAccountAmount(value: number): string {
  if (!Number.isFinite(value)) return "";
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Whole-number count, e.g. 2,543,000. */
export function formatLetterQuantity(value: number): string {
  if (!Number.isFinite(value)) return "";
  return Math.round(value).toLocaleString("en-US");
}

export function formatLetterRate(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return "";
  return `${rate.toFixed(2)}%`;
}

export function normalizePartyKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function yearFromIso(iso: string): string {
  const m = /^(\d{4})/.exec(iso.trim());
  return m?.[1] ?? String(new Date().getFullYear());
}

function stripTrailingPunctuation(line: string): string {
  return line.trim().replace(/[.,]+$/, "").trim();
}

/**
 * Recipient block in the sample-letter form:
 * name, then each following line ending in a comma, and the last line ending in a period.
 */
export function formatAddresseeLines(addressee: {
  contactName: string;
  contactTitle: string;
  organization: string;
  addressLines: string[];
}): string[] {
  const lines = [
    addressee.contactName,
    addressee.contactTitle,
    addressee.organization,
    ...addressee.addressLines,
  ]
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line, index) => {
    if (index === 0) return stripTrailingPunctuation(line) || line;
    const bare = stripTrailingPunctuation(line);
    if (!bare) return line;
    return index === lines.length - 1 ? `${bare}.` : `${bare},`;
  });
}
