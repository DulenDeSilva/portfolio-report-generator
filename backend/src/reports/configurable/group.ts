import { money, sum } from "../../core/money.js";
import type { Money } from "../../core/money.js";
import { calendarParts, monthName } from "../shared/dates.js";
import type {
  ConfigurableGroupBy,
  ConfigurableRow,
  ConfigurableSortBy,
  ConfigurableTypeId,
} from "./types.js";
import { CONFIGURABLE_TYPE_LABELS } from "./types.js";

export interface ConfigurableGroup {
  /** Stable key, e.g. "TREASURY_BONDS", "Bank of Ceylon", "2026-12". */
  key: string;
  /** Heading shown for the group. Empty when the report is not grouped. */
  label: string;
  rows: ConfigurableRow[];
  subtotal: Money;
}

export interface ConfigurableGrouped {
  groups: ConfigurableGroup[];
  grandTotal: Money;
  rowCount: number;
}

export interface GroupOptions {
  groupBy: ConfigurableGroupBy;
  sortBy: ConfigurableSortBy;
  sortDir: "asc" | "desc";
}

const TYPE_ORDER: ConfigurableTypeId[] = [
  "FIXED_DEPOSITS",
  "REPOS",
  "TREASURY_BONDS",
  "DEBENTURES",
  "SAVINGS",
  "LOANS",
];

const NO_INSTITUTION = "No institution";
const NO_MATURITY = "No maturity date";

function dayNumber(d: Date | undefined): number | undefined {
  if (!d) return undefined;
  const p = calendarParts(d);
  return Date.UTC(p.year, p.month - 1, p.day);
}

function sortValue(row: ConfigurableRow, by: ConfigurableSortBy): number | string | undefined {
  switch (by) {
    case "maturity":
      return dayNumber(row.maturityDate);
    case "start":
      return dayNumber(row.startDate);
    case "amount":
      return row.amount.toNumber();
    case "rate":
      return row.rate;
    case "institution":
      return row.institution ? row.institution.toLowerCase() : undefined;
  }
}

function compareValues(a: number | string, b: number | string): number {
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b, "en");
  return Number(a) - Number(b);
}

/**
 * Sorts by the chosen field. Rows with no value for it (for example the savings and loans
 * balances when sorting by maturity) always go last, whatever the direction. Ties fall back to
 * institution, then file number, so the order is the same on every run.
 */
export function sortConfigurableRows(
  rows: ConfigurableRow[],
  sortBy: ConfigurableSortBy,
  sortDir: "asc" | "desc",
): ConfigurableRow[] {
  const direction = sortDir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, sortBy);
    const vb = sortValue(b, sortBy);
    if (va === undefined && vb !== undefined) return 1;
    if (va !== undefined && vb === undefined) return -1;
    if (va !== undefined && vb !== undefined) {
      const diff = compareValues(va, vb) * direction;
      if (diff !== 0) return diff;
    }
    // No institution (the loans balance) sorts after every named institution.
    if (!a.institution !== !b.institution) return a.institution ? -1 : 1;
    return (
      a.institution.localeCompare(b.institution, "en") ||
      a.fileNo.localeCompare(b.fileNo, "en", { numeric: true }) ||
      a.type.localeCompare(b.type, "en")
    );
  });
}

interface GroupKey {
  key: string;
  label: string;
  order: number | string;
}

function groupKeyOf(row: ConfigurableRow, by: ConfigurableGroupBy): GroupKey {
  switch (by) {
    case "type":
      return {
        key: row.kind,
        label: CONFIGURABLE_TYPE_LABELS[row.kind],
        order: TYPE_ORDER.indexOf(row.kind),
      };
    case "institution": {
      const name = row.institution || NO_INSTITUTION;
      return { key: name, label: name, order: row.institution ? name.toLowerCase() : "￿" };
    }
    case "maturityMonth": {
      if (!row.maturityDate) return { key: "none", label: NO_MATURITY, order: Number.MAX_SAFE_INTEGER };
      const p = calendarParts(row.maturityDate);
      return {
        key: `${p.year}-${String(p.month).padStart(2, "0")}`,
        label: `${monthName(p.month)} ${p.year}`,
        order: p.year * 100 + p.month,
      };
    }
    case "none":
      return { key: "all", label: "", order: 0 };
  }
}

/** Sorts, groups and totals the selected rows. Each group carries its own subtotal. */
export function groupConfigurableRows(
  rows: ConfigurableRow[],
  options: GroupOptions,
): ConfigurableGrouped {
  const sorted = sortConfigurableRows(rows, options.sortBy, options.sortDir);
  const buckets = new Map<string, { meta: GroupKey; rows: ConfigurableRow[] }>();
  for (const row of sorted) {
    const meta = groupKeyOf(row, options.groupBy);
    const bucket = buckets.get(meta.key) ?? { meta, rows: [] };
    bucket.rows.push(row);
    buckets.set(meta.key, bucket);
  }

  const groups = [...buckets.values()]
    .sort((a, b) => compareValues(a.meta.order, b.meta.order))
    .map((b) => ({
      key: b.meta.key,
      label: b.meta.label,
      rows: b.rows,
      subtotal: sum(b.rows.map((r) => r.amount)),
    }));

  return {
    groups,
    grandTotal: groups.length > 0 ? sum(groups.map((g) => g.subtotal)) : money(0),
    rowCount: rows.length,
  };
}
