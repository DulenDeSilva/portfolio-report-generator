import { formatMoney, money } from "../../core/money.js";
import type { MasterPortfolio } from "../../core/types.js";
import { calendarParts, monthName } from "../shared/dates.js";
import { formatRate } from "../shared/formatting.js";
import { selectConfigurableRows } from "./filter.js";
import { groupConfigurableRows, type ConfigurableGrouped } from "./group.js";
import type {
  ConfigurableColumnId,
  ConfigurableContext,
  ConfigurableRequest,
  ConfigurableRow,
  NumberRange,
} from "./types.js";
import { CONFIGURABLE_COLUMN_LABELS, CONFIGURABLE_TYPE_LABELS } from "./types.js";

export interface ConfigurableReport {
  entity: string;
  asAtLabel: string;
  title: string;
  /** One line per active selection, printed under the title. Empty when nothing is filtered. */
  filterSummary: string[];
  columns: ConfigurableColumnId[];
  groupBy: ConfigurableRequest["groupBy"];
  showSubtotals: boolean;
  showGrandTotal: boolean;
  grouped: ConfigurableGrouped;
}

const GROUP_LABELS: Record<ConfigurableRequest["groupBy"], string> = {
  type: "Investment type",
  institution: "Institution",
  maturityMonth: "Maturity month",
  none: "None",
};

const SORT_LABELS: Record<ConfigurableRequest["sortBy"], string> = {
  maturity: "Maturity date",
  start: "Start date",
  amount: "Amount",
  rate: "Interest rate",
  institution: "Institution",
};

/** DD.MM.YYYY from the calendar day, whether the date is UTC midnight or local midnight. */
function formatCalendarDate(d: Date): string {
  const { year, month, day } = calendarParts(d);
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`;
}

/** Column alignment, shared by every output so they agree. */
export function columnAlign(id: ConfigurableColumnId): "left" | "right" | "center" {
  switch (id) {
    case "amount":
    case "rate":
    case "couponRate":
      return "right";
    case "fileNo":
    case "period":
    case "start":
    case "maturity":
    case "rating":
      return "center";
    default:
      return "left";
  }
}

/** The text a cell prints in the preview, PDF and CSV. Excel uses numbers for amount and rates. */
export function cellText(row: ConfigurableRow, id: ConfigurableColumnId): string {
  switch (id) {
    case "fileNo":
      return row.fileNo;
    case "institution":
      return row.institution;
    case "type":
      return row.type;
    case "portfolio":
      return row.portfolio ?? "";
    case "amount":
      return formatMoney(row.amount);
    case "rate":
      return formatRate(row.rate);
    case "couponRate":
      return formatRate(row.couponRate);
    case "period":
      return row.period ?? "";
    case "start":
      return row.startDate ? formatCalendarDate(row.startDate) : "";
    case "maturity":
      return row.maturityDate ? formatCalendarDate(row.maturityDate) : "";
    case "rating":
      return row.rating ?? "";
  }
}

function rangeText(range: NumberRange, format: (n: number) => string): string | undefined {
  if (range.min === undefined && range.max === undefined) return undefined;
  if (range.min !== undefined && range.max !== undefined) return `${format(range.min)} to ${format(range.max)}`;
  return range.min !== undefined ? `${format(range.min)} and above` : `up to ${format(range.max!)}`;
}

function isoToDots(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

/** Human-readable lines for the selections that are switched on. */
export function describeFilters(req: ConfigurableRequest): string[] {
  const lines: string[] = [];
  if (req.types.length > 0) {
    lines.push(`Investment types: ${req.types.map((t) => CONFIGURABLE_TYPE_LABELS[t]).join(", ")}`);
  }

  const dateName = req.dateField === "maturity" ? "Maturity date" : "Start date";
  if (req.year !== undefined) {
    const parts: string[] = [];
    if (req.day !== undefined && req.month !== undefined) {
      parts.push(`${String(req.day).padStart(2, "0")} ${monthName(req.month)} ${req.year}`);
    } else if (req.month !== undefined) {
      parts.push(`${monthName(req.month)} ${req.year}`);
    } else {
      parts.push(String(req.year));
    }
    lines.push(`${dateName}: ${parts[0]}`);
  }
  if (req.from || req.to) {
    const text =
      req.from && req.to
        ? `${isoToDots(req.from)} to ${isoToDots(req.to)}`
        : req.from
          ? `from ${isoToDots(req.from)}`
          : `up to ${isoToDots(req.to!)}`;
    lines.push(`${dateName} range: ${text}`);
  }
  if (req.maturingWithinDays !== undefined) {
    lines.push(`Maturing within ${req.maturingWithinDays} day${req.maturingWithinDays === 1 ? "" : "s"}`);
  }
  if (req.institutions.length > 0) lines.push(`Institutions: ${req.institutions.join(", ")}`);
  if (req.portfolios.length > 0) lines.push(`Portfolios: ${req.portfolios.join(", ")}`);
  if (req.ratings.length > 0) lines.push(`Credit ratings: ${req.ratings.join(", ")}`);
  const rate = rangeText(req.rate, (n) => `${n.toFixed(2)}%`);
  if (rate) lines.push(`Interest rate: ${rate}`);
  const amount = rangeText(req.amount, (n) => `Rs. ${formatMoney(money(n))}`);
  if (amount) lines.push(`Amount: ${amount}`);

  lines.push(
    `Grouped by: ${GROUP_LABELS[req.groupBy]}; sorted by ${SORT_LABELS[req.sortBy].toLowerCase()} (${req.sortDir === "asc" ? "ascending" : "descending"})`,
  );
  return lines;
}

/** Selects, groups and describes the report for one request. */
export function buildConfigurableReport(
  master: MasterPortfolio,
  req: ConfigurableRequest,
  ctx: ConfigurableContext,
): ConfigurableReport {
  const rows = selectConfigurableRows(master, req, ctx);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Investments as at ${master.asAtLabel} - Custom Report`,
    filterSummary: describeFilters(req),
    columns: req.columns,
    groupBy: req.groupBy,
    showSubtotals: req.showSubtotals,
    showGrandTotal: req.showGrandTotal,
    grouped: groupConfigurableRows(rows, req),
  };
}

/** JSON for the on-screen preview. Amounts are plain strings so nothing is rounded twice. */
export function configurablePreviewBody(report: ConfigurableReport) {
  return {
    entity: report.entity,
    asAtLabel: report.asAtLabel,
    title: report.title,
    filterSummary: report.filterSummary,
    groupBy: report.groupBy,
    showSubtotals: report.showSubtotals,
    showGrandTotal: report.showGrandTotal,
    columns: report.columns.map((id) => ({
      id,
      label: CONFIGURABLE_COLUMN_LABELS[id],
      align: columnAlign(id),
    })),
    rowCount: report.grouped.rowCount,
    grandTotal: report.grouped.grandTotal.toFixed(2),
    groups: report.grouped.groups.map((g) => ({
      key: g.key,
      label: g.label,
      count: g.rows.length,
      subtotal: g.subtotal.toFixed(2),
      rows: g.rows.map((row) => ({
        kind: row.kind,
        isBalance: row.isBalance,
        cells: Object.fromEntries(report.columns.map((id) => [id, cellText(row, id)])),
      })),
    })),
  };
}
