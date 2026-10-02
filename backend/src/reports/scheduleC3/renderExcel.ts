import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { maturityMonthBarChartPng } from "../shared/chartImage.js";
import { formatDate, monthOf } from "../shared/dates.js";
import {
  PAGE_SETUP,
  THIN,
  embedChart,
  moneyCell,
  rateCell,
  wholeFormulaCell,
  writeExcelBuffer,
  writeExcelFile,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import type { ScheduleC3Report } from "./types.js";

const MAIN_LAST_COL = 9;
const WHOLE_FMT = "#,##0";
const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };

function styleHeaderCell(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 8 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

/** Vertical borders always; horizontal only at month-group boundaries. */
function styleBodyCell(
  cell: ExcelJS.Cell,
  align: "left" | "right" | "center" = "left",
  opts: { top?: boolean; bottom?: boolean } = {},
): void {
  cell.alignment = { horizontal: align, vertical: "middle" };
  cell.border = {
    left: THIN,
    right: THIN,
    top: opts.top ? THIN : undefined,
    bottom: opts.bottom ? THIN : undefined,
  };
}

export async function renderScheduleC3Excel(
  report: ScheduleC3Report,
  outputPath: string,
): Promise<void> {
  await writeExcelFile(buildScheduleC3Workbook(report), outputPath);
}

export async function renderScheduleC3ExcelBuffer(report: ScheduleC3Report): Promise<Buffer> {
  return writeExcelBuffer(buildScheduleC3Workbook(report));
}

function buildScheduleC3Workbook(report: ScheduleC3Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C3", { pageSetup: PAGE_SETUP });

  ws.getColumn(2).width = 9;
  ws.getColumn(3).width = 24;
  ws.getColumn(4).width = 18;
  ws.getColumn(5).width = 14;
  ws.getColumn(6).width = 11;
  ws.getColumn(7).width = 14;
  ws.getColumn(8).width = 16;
  ws.getColumn(9).width = 20;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, MAIN_LAST_COL, {
    scheduleLabel: report.scheduleLabel,
  });

  const h = ws.getRow(headerRow);
  h.height = 28;
  h.getCell(2).value = "FILE NO";
  h.getCell(3).value = "NAME OF INSTITUTION";
  h.getCell(4).value = "TYPE OF INVESTMENT";
  h.getCell(5).value = "INTEREST RATE (%)";
  h.getCell(6).value = "PERIOD";
  h.getCell(7).value = "MATURITY DATE";
  h.getCell(8).value = "AMOUNT (Rs.)";
  h.getCell(9).value = "TOTAL AMOUNT (Rs.)";
  for (let c = 2; c <= 9; c++) styleHeaderCell(h.getCell(c));

  let rowIdx = headerRow + 1;
  for (let i = 0; i < report.rows.length; i++) {
    const row = report.rows[i];
    const prevMonth = i > 0 ? monthOf(report.rows[i - 1].maturityDate) : null;
    const month = monthOf(row.maturityDate);
    const isFirstInMonth = prevMonth === null || month !== prevMonth;
    const isLastInMonth = row.monthSubtotal !== undefined;

    const r = ws.getRow(rowIdx);
    r.getCell(2).value = Number(row.fileNo) || row.fileNo;
    styleBodyCell(r.getCell(2), "center", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(3).value = row.institution;
    styleBodyCell(r.getCell(3), "left", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(4).value = row.type;
    styleBodyCell(r.getCell(4), "left", { top: isFirstInMonth, bottom: isLastInMonth });
    rateCell(r.getCell(5), row.interestRate);
    styleBodyCell(r.getCell(5), "right", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(6).value = row.period ?? "";
    styleBodyCell(r.getCell(6), "center", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(7).value = formatDate(row.maturityDate);
    styleBodyCell(r.getCell(7), "center", { top: isFirstInMonth, bottom: isLastInMonth });
    wholeAmount(r.getCell(8), row.amount.toNumber());
    styleBodyCell(r.getCell(8), "right", { top: isFirstInMonth, bottom: isLastInMonth });
    if (row.monthSubtotal !== undefined) wholeAmount(r.getCell(9), row.monthSubtotal.toNumber());
    styleBodyCell(r.getCell(9), "right", { top: isFirstInMonth, bottom: isLastInMonth });
    rowIdx++;
  }

  ws.mergeCells(`B${rowIdx}:H${rowIdx}`);
  ws.getCell(`B${rowIdx}`).value = "Total (Rs.)";
  ws.getCell(`B${rowIdx}`).alignment = { horizontal: "left", vertical: "middle" };
  ws.getCell(`B${rowIdx}`).font = { bold: true };
  ws.getCell(`B${rowIdx}`).border = TABLE_BORDER;
  wholeAmount(ws.getCell(`I${rowIdx}`), report.grandTotal.toNumber(), true);
  styleBodyCell(ws.getCell(`I${rowIdx}`), "right");
  rowIdx = writeSummaryBlock(ws, report, rowIdx + 2);

  if (report.summary.months.length > 0) {
    const chart = maturityMonthBarChartPng(
      report.summary.months.map((m) => ({ monthName: m.monthName, total: m.total.toNumber() })),
      report.year,
      { width: 520, height: 320, colors: report.chartColors },
    );
    embedChart(wb, ws, chart, 1, rowIdx - 1);
    rowIdx += 18;
  }

  ws.getCell(rowIdx, MAIN_LAST_COL).value = `Page - ${report.pageNumber}`;
  return wb;
}

function writeSummaryBlock(ws: ExcelJS.Worksheet, report: ScheduleC3Report, startRow: number): number {
  const { summary } = report;
  if (summary.months.length === 0) return startRow;

  const firstCol = 2;
  const typeStartCol = firstCol + 1;
  const lastCol = firstCol + summary.types.length + 1;
  const typeEndCol = lastCol - 1;
  let rowIdx = startRow;

  ws.getColumn(firstCol).width = 14;
  for (let col = typeStartCol; col <= lastCol; col++) ws.getColumn(col).width = 18;

  ws.mergeCells(rowIdx, firstCol, rowIdx, lastCol);
  const titleCell = ws.getCell(rowIdx, firstCol);
  titleCell.value = "Summary";
  titleCell.font = { bold: true, size: 10 };
  titleCell.alignment = { horizontal: "center" };
  rowIdx++;

  const h1 = ws.getRow(rowIdx);
  h1.height = 16;
  h1.getCell(firstCol).value = "Maturities in";
  let c = firstCol + 1;
  for (const t of summary.types) {
    h1.getCell(c).value = t.label;
    c++;
  }
  h1.getCell(lastCol).value = "Total";
  for (let col = firstCol; col <= lastCol; col++) styleHeaderCell(h1.getCell(col));

  const h2 = ws.getRow(rowIdx + 1);
  h2.height = 16;
  h2.getCell(firstCol).value = String(summary.year);
  c = firstCol + 1;
  for (const t of summary.types) {
    h2.getCell(c).value = "(Rs.)";
    c++;
  }
  h2.getCell(lastCol).value = "(Rs.)";
  for (let col = firstCol; col <= lastCol; col++) styleHeaderCell(h2.getCell(col));
  rowIdx += 2;

  const dataStartRow = rowIdx;
  const typeStartLetter = colLetter(typeStartCol);
  const typeEndLetter = colLetter(typeEndCol);
  const totalLetter = colLetter(lastCol);

  for (const m of summary.months) {
    const r = ws.getRow(rowIdx);
    r.getCell(firstCol).value = m.monthName;
    styleBodyCell(r.getCell(firstCol), "left", { top: true, bottom: true });
    c = typeStartCol;
    for (const t of summary.types) {
      const amt = m.byType[t.type];
      if (!amt.isZero()) wholeAmount(r.getCell(c), amt.toNumber());
      styleBodyCell(r.getCell(c), "right", { top: true, bottom: true });
      c++;
    }
    wholeAmountFormula(
      r.getCell(lastCol),
      `SUM(${typeStartLetter}${rowIdx}:${typeEndLetter}${rowIdx})`,
    );
    styleBodyCell(r.getCell(lastCol), "right", { top: true, bottom: true });
    rowIdx++;
  }

  const dataEndRow = rowIdx - 1;
  const totalRow = ws.getRow(rowIdx);
  totalRow.getCell(firstCol).value = "Total";
  totalRow.getCell(firstCol).font = { bold: true };
  styleBodyCell(totalRow.getCell(firstCol), "left", { top: true, bottom: true });
  c = typeStartCol;
  for (const t of summary.types) {
    const letter = colLetter(c);
    wholeAmountFormula(
      totalRow.getCell(c),
      `SUM(${letter}${dataStartRow}:${letter}${dataEndRow})`,
      true,
    );
    styleBodyCell(totalRow.getCell(c), "right", { top: true, bottom: true });
    c++;
  }
  wholeAmountFormula(
    totalRow.getCell(lastCol),
    `SUM(${totalLetter}${dataStartRow}:${totalLetter}${dataEndRow})`,
    true,
  );
  const totalValCell = totalRow.getCell(lastCol);
  styleBodyCell(totalValCell, "right", { top: true, bottom: true });
  totalValCell.border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };

  for (let col = firstCol; col < lastCol; col++) {
    const cell = totalRow.getCell(col);
    cell.border = { ...cell.border, ...DOUBLE_BOTTOM };
  }

  return rowIdx + 2;
}

function wholeAmount(cell: ExcelJS.Cell, value: number, bold = false): void {
  moneyCell(cell, value, bold);
  cell.numFmt = WHOLE_FMT;
}

function wholeAmountFormula(cell: ExcelJS.Cell, formula: string, bold = false): void {
  wholeFormulaCell(cell, formula, { bold });
  cell.numFmt = WHOLE_FMT;
}

function colLetter(col: number): string {
  return String.fromCharCode(64 + col);
}

export function describeScheduleC3(report: ScheduleC3Report): string {
  return [
    report.entity,
    report.title,
    `${report.scheduleLabel} | Page ${report.pageNumber}`,
    `Rows: ${report.rows.length} | Grand total: ${formatMoney(report.grandTotal)}`,
  ].join("\n");
}
