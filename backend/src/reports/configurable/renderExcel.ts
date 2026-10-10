import ExcelJS from "exceljs";
import {
  PAGE_SETUP_A4_LANDSCAPE,
  THIN,
  moneyCell,
  rateCell,
  writeExcelBuffer,
  writeExcelFile,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import { cellText, columnAlign, type ConfigurableReport } from "./report.js";
import type { ConfigurableColumnId, ConfigurableRow } from "./types.js";
import { CONFIGURABLE_COLUMN_LABELS } from "./types.js";

const FIRST_COL = 2;
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const COLUMN_WIDTH: Record<ConfigurableColumnId, number> = {
  fileNo: 10,
  institution: 28,
  type: 20,
  portfolio: 24,
  amount: 20,
  rate: 12,
  couponRate: 14,
  period: 12,
  start: 14,
  maturity: 14,
  rating: 12,
};

export async function renderConfigurableExcel(
  report: ConfigurableReport,
  outputPath: string,
): Promise<void> {
  await writeExcelFile(buildWorkbook(report), outputPath);
}

export async function renderConfigurableExcelBuffer(report: ConfigurableReport): Promise<Buffer> {
  return writeExcelBuffer(buildWorkbook(report));
}

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 8 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = BORDER;
}

/** Numbers stay numbers (amount, rates); everything else is the same text as the other outputs. */
function writeCell(cell: ExcelJS.Cell, row: ConfigurableRow, id: ConfigurableColumnId): void {
  if (id === "amount") {
    moneyCell(cell, row.amount.toNumber());
  } else if (id === "rate") {
    rateCell(cell, row.rate);
  } else if (id === "couponRate") {
    rateCell(cell, row.couponRate);
  } else if (id === "fileNo") {
    cell.value = Number(row.fileNo) || row.fileNo;
  } else {
    cell.value = cellText(row, id);
  }
  cell.alignment = { horizontal: columnAlign(id), vertical: "middle", wrapText: id === "institution" };
  cell.border = BORDER;
}

function writeTotalRow(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  lastCol: number,
  amountCol: number,
  label: string,
  value: number,
): void {
  const r = ws.getRow(rowIdx);
  for (let c = FIRST_COL; c <= lastCol; c++) {
    const cell = r.getCell(c);
    cell.border = BORDER;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
  }
  if (amountCol > FIRST_COL) {
    ws.mergeCells(rowIdx, FIRST_COL, rowIdx, amountCol - 1);
    const labelCell = ws.getCell(rowIdx, FIRST_COL);
    labelCell.value = label;
    labelCell.font = { bold: true };
    labelCell.alignment = { horizontal: "right", vertical: "middle" };
  }
  moneyCell(r.getCell(amountCol), value, true);
  if (amountCol === FIRST_COL && lastCol > amountCol) {
    // Amount is the first column, so there is no room before it: put the label after it.
    if (lastCol > amountCol + 1) ws.mergeCells(rowIdx, amountCol + 1, rowIdx, lastCol);
    const labelCell = ws.getCell(rowIdx, amountCol + 1);
    labelCell.value = label;
    labelCell.font = { bold: true };
    labelCell.alignment = { horizontal: "left", vertical: "middle" };
  }
}

function buildWorkbook(report: ConfigurableReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  // Landscape A4, one page wide and as many pages tall as the rows need (the shared landscape
// setup squeezes everything onto a single page, which is unreadable for a long list).
const ws = wb.addWorksheet("Custom Report", {
    pageSetup: { ...PAGE_SETUP_A4_LANDSCAPE, fitToHeight: 0 },
  });
  const ids = report.columns;
  const lastCol = FIRST_COL + ids.length - 1;
  const amountCol = FIRST_COL + ids.indexOf("amount");

  ids.forEach((id, i) => {
    ws.getColumn(FIRST_COL + i).width = COLUMN_WIDTH[id];
  });

  const headerRow = writeTitleBlock(ws, report.entity, report.title, lastCol);

  // The selected filters, wrapped, in the row between the title and the column headings.
  ws.mergeCells(3, 1, 3, lastCol);
  const summary = ws.getCell(3, 1);
  summary.value = report.filterSummary.join("   |   ");
  summary.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  summary.font = { size: 9 };
  ws.getRow(3).height = Math.max(15, 13 * Math.ceil(summary.value.toString().length / 150));

  // Keep the column headings visible on screen and repeat them on every printed page.
  ws.views = [{ state: "frozen", ySplit: headerRow }];
  ws.pageSetup.printTitlesRow = `${headerRow}:${headerRow}`;

  const h = ws.getRow(headerRow);
  h.height = 24;
  ids.forEach((id, i) => {
    const cell = h.getCell(FIRST_COL + i);
    cell.value = CONFIGURABLE_COLUMN_LABELS[id].toUpperCase();
    styleHeader(cell);
  });

  let rowIdx = headerRow + 1;
  if (report.grouped.rowCount === 0) {
    ws.mergeCells(rowIdx, FIRST_COL, rowIdx, lastCol);
    const empty = ws.getCell(rowIdx, FIRST_COL);
    empty.value = "No investments match the selected filters.";
    empty.font = { italic: true };
    empty.alignment = { horizontal: "center" };
    return wb;
  }

  const grouped = report.groupBy !== "none";
  for (const group of report.grouped.groups) {
    if (grouped) {
      ws.mergeCells(rowIdx, FIRST_COL, rowIdx, lastCol);
      const heading = ws.getCell(rowIdx, FIRST_COL);
      heading.value = group.label;
      heading.font = { bold: true };
      heading.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCE6F1" } };
      heading.border = BORDER;
      rowIdx++;
    }
    for (const row of group.rows) {
      const r = ws.getRow(rowIdx);
      ids.forEach((id, i) => writeCell(r.getCell(FIRST_COL + i), row, id));
      rowIdx++;
    }
    if (grouped && report.showSubtotals) {
      writeTotalRow(ws, rowIdx++, lastCol, amountCol, `Subtotal - ${group.label}`, group.subtotal.toNumber());
    }
  }

  if (report.showGrandTotal) {
    writeTotalRow(ws, rowIdx + 1, lastCol, amountCol, "Grand Total", report.grouped.grandTotal.toNumber());
  }
  return wb;
}
