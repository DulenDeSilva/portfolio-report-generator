import type ExcelJS from "exceljs";

/**
 * Unwrap an ExcelJS cell value into a primitive: number | string | Date | null.
 * Handles formula results, rich text, hyperlinks and shared formulas.
 */
export function rawValue(value: ExcelJS.CellValue | undefined): number | string | Date | boolean | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === "object") {
    const v = value as unknown as Record<string, unknown>;
    if ("result" in v) return rawValue(v.result as ExcelJS.CellValue);
    if ("richText" in v && Array.isArray(v.richText)) {
      return (v.richText as Array<{ text?: string }>).map((t) => t.text ?? "").join("");
    }
    if ("text" in v && typeof v.text === "string") return v.text;
    if ("error" in v) return null;
    return null;
  }
  return value as number | string | boolean;
}

export function asString(value: ExcelJS.CellValue | undefined): string {
  const v = rawValue(value);
  if (v === null) return "";
  if (v instanceof Date) return v.toISOString();
  return String(v).trim();
}

export function asNumber(value: ExcelJS.CellValue | undefined): number | undefined {
  const v = rawValue(value);
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = v.replace(/,/g, "").trim();
    if (cleaned === "") return undefined;
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * Coerce a cell to a Date. Accepts Excel Date cells and common text formats
 * seen in the master: `dd.mm.yyyy` and `dd/mm/yyyy` (also `m/d/yyyy`).
 */
export function asDate(value: ExcelJS.CellValue | undefined): Date | undefined {
  const v = rawValue(value);
  if (v instanceof Date) return v;
  if (typeof v === "string") {
    const s = v.trim();
    const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const year = Number(m[3]);
      // Day-first (dd.mm.yyyy) is the dominant format in these sheets; fall
      // back to month-first only when the first part can't be a day.
      let day = a;
      let month = b;
      if (a > 12 && b <= 12) {
        day = a;
        month = b;
      } else if (b > 12 && a <= 12) {
        day = b;
        month = a;
      }
      return new Date(Date.UTC(year, month - 1, day));
    }
  }
  return undefined;
}
