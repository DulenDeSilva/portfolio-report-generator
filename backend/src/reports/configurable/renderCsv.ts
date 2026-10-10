import { cellText, type ConfigurableReport } from "./report.js";
import { CONFIGURABLE_COLUMN_LABELS } from "./types.js";

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Flat CSV of the matching rows: one line per investment, no subtotal or total lines, so it loads
 * straight into a spreadsheet or database. When the report is grouped, the group name is the
 * first column. Starts with a byte order mark so Excel reads the text as UTF-8.
 */
export function renderConfigurableCsv(report: ConfigurableReport): string {
  const grouped = report.groupBy !== "none";
  const header = [
    ...(grouped ? ["Group"] : []),
    ...report.columns.map((id) => CONFIGURABLE_COLUMN_LABELS[id]),
  ];
  const lines = [header.map(csvField).join(",")];
  for (const group of report.grouped.groups) {
    for (const row of group.rows) {
      const cells = report.columns.map((id) =>
        // Amount without thousands separators, so spreadsheets read it as a number.
        id === "amount" ? row.amount.toFixed(2) : cellText(row, id),
      );
      lines.push([...(grouped ? [group.label] : []), ...cells].map(csvField).join(","));
    }
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}
