import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { periodWiseMaturityBarChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  THIN,
  embedChart,
  moneyCell,
  writeExcelBuffer,
  writeExcelFile,
} from "../shared/excelStyle.js";
import type { ScheduleC4Report } from "./types.js";

const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };
const LABEL_COL = 2;
const AMOUNT_COL = 3;
const LAST_COL = 6;
const CHART_WIDTH = 700;
const CHART_HEIGHT = 300;

export async function renderScheduleC4ExcelBuffer(report: ScheduleC4Report): Promise<Buffer> {
  return writeExcelBuffer(buildWorkbook(report));
}

export async function renderScheduleC4Excel(
  report: ScheduleC4Report,
  outputPath: string,
): Promise<void> {
  await writeExcelFile(buildWorkbook(report), outputPath);
}

function buildWorkbook(report: ScheduleC4Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Period wise", {
    pageSetup: { ...PAGE_SETUP, fitToHeight: 1 },
    views: [{ showGridLines: false }],
  });

  ws.getColumn(1).width = 3;
  ws.getColumn(LABEL_COL).width = 30;
  ws.getColumn(AMOUNT_COL).width = 24;
  ws.getColumn(4).width = 16;
  ws.getColumn(5).width = 16;
  ws.getColumn(LAST_COL).width = 18;

  writeTitle(ws, report);

  let rowIdx = 4;
  const header = ws.getRow(rowIdx);
  header.height = 24;
  header.getCell(LABEL_COL).value = "Maturing in";
  header.getCell(AMOUNT_COL).value = "Total Maturity (Rs.)";
  styleHeader(header.getCell(LABEL_COL));
  styleHeader(header.getCell(AMOUNT_COL));
  rowIdx++;

  const dataStartRow = rowIdx;
  for (const year of report.years) {
    const row = ws.getRow(rowIdx);
    row.height = 20;
    row.getCell(LABEL_COL).value = year.year;
    styleBody(row.getCell(LABEL_COL), "center");
    writeAmount(row.getCell(AMOUNT_COL), year.amount.toNumber());
    rowIdx++;
  }

  const dataEndRow = rowIdx - 1;
  writeTotalRow(ws, rowIdx, "Total", `SUM(C${dataStartRow}:C${dataEndRow})`, report.totalMaturities.toNumber());
  rowIdx++;

  writeAmountRow(ws, rowIdx, "Savings A/C", report.savings?.toNumber());
  rowIdx++;
  writeAmountRow(ws, rowIdx, "Loans to Members at 10%", report.loans?.toNumber());
  rowIdx++;
  writeTotalRow(ws, rowIdx, "Total Investments", undefined, report.totalPortfolio?.toNumber());
  rowIdx += 2;

  if (report.years.length > 0) {
    const chart = periodWiseMaturityBarChartPng(
      report.years.map((year) => ({ year: year.year, total: year.amount.toNumber() })),
      { width: CHART_WIDTH, height: CHART_HEIGHT, colors: report.chartColors },
    );
    embedChart(wb, ws, chart, LABEL_COL - 1, rowIdx - 1);
    rowIdx += Math.ceil(chart.height / 18) + 2;
  }

  writeLoansComparison(ws, report, rowIdx);
  ws.pageSetup.printArea = `A1:F${Math.max(rowIdx + 6, 40)}`;
  ws.pageSetup.horizontalCentered = true;
  return wb;
}

function writeTitle(ws: ExcelJS.Worksheet, report: ScheduleC4Report): void {
  ws.mergeCells(1, 1, 1, LAST_COL - 1);
  const entity = ws.getCell(1, 1);
  entity.value = report.entity;
  entity.font = { bold: true, size: 14 };
  entity.alignment = { horizontal: "center", vertical: "middle" };
  const schedule = ws.getCell(1, LAST_COL);
  schedule.value = report.scheduleLabel;
  schedule.font = { bold: true, size: 11 };
  schedule.alignment = { horizontal: "right", vertical: "middle" };
  ws.getRow(1).height = 22;

  ws.mergeCells(2, 1, 2, LAST_COL);
  const title = ws.getCell(2, 1);
  title.value = report.title;
  title.font = { bold: true, size: 13 };
  title.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 22;
}

function writeAmountRow(ws: ExcelJS.Worksheet, rowIdx: number, label: string, amount?: number): void {
  const row = ws.getRow(rowIdx);
  row.height = 20;
  row.getCell(LABEL_COL).value = label;
  styleBody(row.getCell(LABEL_COL), "left");
  if (amount !== undefined) writeAmount(row.getCell(AMOUNT_COL), amount);
  else styleBody(row.getCell(AMOUNT_COL), "right");
}

function writeTotalRow(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  label: string,
  formula: string | undefined,
  amount?: number,
): void {
  const row = ws.getRow(rowIdx);
  row.height = 22;
  const labelCell = row.getCell(LABEL_COL);
  labelCell.value = label;
  labelCell.font = { bold: true, size: 11 };
  styleBody(labelCell, "left");
  labelCell.font = { bold: true, size: 11 };

  const amountCell = row.getCell(AMOUNT_COL);
  if (formula) {
    amountCell.value = { formula, result: amount ?? 0 };
  } else if (amount !== undefined) {
    amountCell.value = amount;
  }
  amountCell.numFmt = "#,##0.00";
  amountCell.font = { bold: true, size: 11 };
  amountCell.alignment = { horizontal: "right", vertical: "middle" };
  for (const col of [LABEL_COL, AMOUNT_COL]) {
    row.getCell(col).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
    row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0FA" } };
  }
}

function writeLoansComparison(ws: ExcelJS.Worksheet, report: ScheduleC4Report, startRow: number): void {
  const cmp = report.loansComparison;
  if (!cmp) return;

  let rowIdx = startRow;
  const title = ws.getRow(rowIdx);
  title.height = 24;
  title.getCell(LABEL_COL).value = "Loans to Members";
  title.getCell(AMOUNT_COL).value = "Rs.";
  styleHeader(title.getCell(LABEL_COL));
  styleHeader(title.getCell(AMOUNT_COL));
  title.getCell(LABEL_COL).alignment = { horizontal: "left", vertical: "middle" };
  title.getCell(AMOUNT_COL).alignment = { horizontal: "right", vertical: "middle" };
  rowIdx++;

  for (const row of [
    { label: `As at ${cmp.asAtLabel}`, amount: cmp.asAtAmount.toNumber() },
    { label: `As at ${cmp.compareLabel}`, amount: cmp.compareAmount.toNumber() },
  ]) {
    const excelRow = ws.getRow(rowIdx);
    excelRow.height = 20;
    excelRow.getCell(LABEL_COL).value = row.label;
    styleBody(excelRow.getCell(LABEL_COL), "left");
    writeWholeAmount(excelRow.getCell(AMOUNT_COL), row.amount);
    rowIdx++;
  }

  const change = ws.getRow(rowIdx);
  change.height = 22;
  change.getCell(LABEL_COL).value = cmp.direction;
  styleBody(change.getCell(LABEL_COL), "left");
  change.getCell(LABEL_COL).font = { bold: true, size: 11 };
  writeWholeAmount(change.getCell(AMOUNT_COL), cmp.difference.toNumber(), true);
  for (const col of [LABEL_COL, AMOUNT_COL]) {
    change.getCell(col).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
}

function writeAmount(cell: ExcelJS.Cell, value: number, bold = false): void {
  moneyCell(cell, value, bold);
  cell.font = { bold, size: 11 };
  cell.alignment = { horizontal: "right", vertical: "middle" };
  cell.border = TABLE_BORDER;
}

function writeWholeAmount(cell: ExcelJS.Cell, value: number, bold = false): void {
  cell.value = Math.round(value);
  cell.numFmt = "#,##0";
  cell.font = { bold, size: 11 };
  cell.alignment = { horizontal: "right", vertical: "middle" };
  cell.border = TABLE_BORDER;
}

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
}

function styleBody(cell: ExcelJS.Cell, align: "left" | "right" | "center"): void {
  cell.font = { size: 11 };
  cell.alignment = { horizontal: align, vertical: "middle" };
  cell.border = TABLE_BORDER;
}

export function describeScheduleC4(report: ScheduleC4Report): string {
  return [
    report.entity,
    report.title,
    report.scheduleLabel,
    `Years: ${report.years.length} | Total maturities: ${formatMoney(report.totalMaturities)}`,
  ].join("\n");
}
