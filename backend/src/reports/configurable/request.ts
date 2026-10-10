import type {
  ConfigurableColumnId,
  ConfigurableDateField,
  ConfigurableGroupBy,
  ConfigurableSortBy,
  ConfigurableRequest,
  ConfigurableTypeId,
  NumberRange,
} from "./types.js";
import {
  CONFIGURABLE_COLUMN_LABELS,
  CONFIGURABLE_TYPE_LABELS,
  DEFAULT_CONFIGURABLE_COLUMNS,
} from "./types.js";

const VALID_TYPES = new Set(Object.keys(CONFIGURABLE_TYPE_LABELS));
const COLUMN_ORDER = Object.keys(CONFIGURABLE_COLUMN_LABELS) as ConfigurableColumnId[];

function blank(raw: unknown): boolean {
  return raw === undefined || raw === null || String(raw).trim() === "";
}

function optionalNumber(raw: unknown, field: string): number | undefined {
  if (blank(raw)) return undefined;
  const n = Number(String(raw).replace(/,/g, ""));
  if (!Number.isFinite(n)) throw new Error(`${field} must be a number.`);
  return n;
}

function optionalInt(raw: unknown, field: string, min: number, max: number): number | undefined {
  const n = optionalNumber(raw, field);
  if (n === undefined) return undefined;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${field} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}

function isoDate(raw: unknown, field: string): string | undefined {
  if (blank(raw)) return undefined;
  const text = String(raw).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) throw new Error(`${field} must be a date in YYYY-MM-DD format.`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCMonth() !== Number(m[2]) - 1) throw new Error(`${field} is not a real date.`);
  return text;
}

function parseJsonList(raw: string): unknown[] {
  const text = raw.trim();
  if (text.startsWith("[")) {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  }
  return text.split(",");
}

function stringList(raw: unknown): string[] {
  if (raw === undefined || raw === null || raw === "") return [];
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? parseJsonList(raw) : [];
  return [...new Set(list.map((v) => String(v).trim()).filter((v) => v !== ""))];
}

function range(raw: unknown, field: string): NumberRange {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const min = optionalNumber(source.min, `${field} minimum`);
  const max = optionalNumber(source.max, `${field} maximum`);
  if (min !== undefined && max !== undefined && min > max) {
    throw new Error(`${field} minimum cannot be more than the maximum.`);
  }
  return { min, max };
}

function choice<T extends string>(raw: unknown, allowed: readonly T[], fallback: T, field: string): T {
  if (blank(raw)) return fallback;
  const value = String(raw).trim();
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`${field} must be one of: ${allowed.join(", ")}.`);
  }
  return value as T;
}

function flag(raw: unknown, fallback: boolean): boolean {
  if (raw === undefined || raw === null || raw === "") return fallback;
  if (typeof raw === "boolean") return raw;
  const text = String(raw).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(text)) return true;
  if (["false", "0", "no", "off"].includes(text)) return false;
  throw new Error("Totals options must be true or false.");
}

/**
 * Columns in the order the form lists them, whatever order they arrive in. Amount is always
 * added. When the user did not pick columns, the defaults apply, plus the credit rating when
 * they filtered by rating.
 */
function parseColumns(raw: unknown, ratingFilter: boolean): ConfigurableColumnId[] {
  const picked = stringList(raw);
  if (picked.length === 0) {
    const defaults = [...DEFAULT_CONFIGURABLE_COLUMNS];
    return ratingFilter ? [...defaults, "rating"] : defaults;
  }
  for (const id of picked) {
    if (!COLUMN_ORDER.includes(id as ConfigurableColumnId)) throw new Error(`Unknown column "${id}".`);
  }
  const wanted = new Set<string>([...picked, "amount"]);
  return COLUMN_ORDER.filter((id) => wanted.has(id));
}

/** Validates the form body into a ConfigurableRequest. Throws a user-readable Error. */
export function parseConfigurableRequest(body: Record<string, unknown>): ConfigurableRequest {
  const config = (
    typeof body.config === "object" && body.config !== null ? body.config : body
  ) as Record<string, unknown>;

  const types = stringList(config.types).map((t) => {
    if (!VALID_TYPES.has(t)) throw new Error(`Unknown investment type "${t}".`);
    return t as ConfigurableTypeId;
  });

  const dateFieldRaw = blank(config.dateField) ? "maturity" : String(config.dateField).trim();
  if (dateFieldRaw !== "maturity" && dateFieldRaw !== "start") {
    throw new Error('dateField must be "maturity" or "start".');
  }
  const dateField: ConfigurableDateField = dateFieldRaw;

  const year = optionalInt(config.year, "Year", 1900, 2200);
  const month = optionalInt(config.month, "Month", 1, 12);
  const day = optionalInt(config.day, "Day", 1, 31);
  if (month !== undefined && year === undefined) throw new Error("Select a year before a month.");
  if (day !== undefined && month === undefined) throw new Error("Select a month before a day.");
  if (year !== undefined && month !== undefined && day !== undefined) {
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCMonth() !== month - 1) throw new Error("That day does not exist in the chosen month.");
  }

  const from = isoDate(config.from, "From date");
  const to = isoDate(config.to, "To date");
  if (from && to && from > to) throw new Error("From date cannot be after the To date.");

  const maturingWithinDays = optionalInt(config.maturingWithinDays, "Maturing within days", 0, 36500);

  return {
    types: [...new Set(types)],
    dateField,
    year,
    month,
    day,
    from,
    to,
    maturingWithinDays,
    institutions: stringList(config.institutions),
    portfolios: stringList(config.portfolios),
    ratings: stringList(config.ratings),
    rate: range(config.rate, "Interest rate"),
    amount: range(config.amount, "Amount"),
    groupBy: choice<ConfigurableGroupBy>(
      config.groupBy,
      ["type", "institution", "maturityMonth", "none"],
      "type",
      "groupBy",
    ),
    sortBy: choice<ConfigurableSortBy>(
      config.sortBy,
      ["maturity", "start", "amount", "rate", "institution"],
      "maturity",
      "sortBy",
    ),
    sortDir: choice(config.sortDir, ["asc", "desc"] as const, "asc", "sortDir"),
    columns: parseColumns(config.columns, stringList(config.ratings).length > 0),
    showSubtotals: flag(config.showSubtotals, true),
    showGrandTotal: flag(config.showGrandTotal, true),
  };
}
