import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { periodWiseMaturityBarChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  THIN,
  embedChart,
  moneyCell,
  wholeFormulaCell,
  writeExcelBuffer,
  writeExcelFile,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import type { ScheduleC4Report } from "./types.js";

const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };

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
  const ws = wb.addWorksheet("Period wise", { pageSetup: PAGE_SETUP });
  const firstCol = 2;
  const amountCol = 3;
  const lastCol = amountCol;

  ws.getColumn(firstCol).width = 22;
  ws.getColumn(amountCol).width = 22;

  let rowIdx = writeTitleBlock(ws, report.entity, report.title, lastCol, {
    scheduleLabel: report.scheduleLabel,
  });

  const h = ws.getRow(rowIdx);
  h.getCell(firstCol).value = "Maturing in";
  h.getCell(amountCol).value = "Total Maturity (Rs.)";
  styleHeader(h.getCell(firstCol));
  styleHeader(h.getCell(amountCol));
  rowIdx++;

  const dataStartRow = rowIdx;
  const amountLetter = "C";

  for (const y of report.years) {
    const r = ws.getRow(rowIdx);
    r.getCell(firstCol).value = y.year;
    styleBody(r.getCell(firstCol), "left");
    moneyCell(r.getCell(amountCol), y.amount.toNumber());
    rowIdx++;
  }

  const dataEndRow = rowIdx - 1;
  const totalRow = ws.getRow(rowIdx);
  totalRow.getCell(firstCol).value = "Total";
  totalRow.getCell(firstCol).font = { bold: true };
  styleBody(totalRow.getCell(firstCol), "left");
  wholeFormulaCell(
    totalRow.getCell(amountCol),
    `SUM(${amountLetter}${dataStartRow}:${amountLetter}${dataEndRow})`,
    { bold: true },
  );
  for (let c = firstCol; c <= lastCol; c++) {
    totalRow.getCell(c).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
  rowIdx++;

  const footerRows: { label: string; amount?: number; double?: boolean }[] = [
    { label: "Savings A/C", amount: report.savings?.toNumber() },
    { label: "Loans to Members at 10%", amount: report.loans?.toNumber() },
    {
      label: "Total Investments",
      amount: report.totalPortfolio?.toNumber(),
      double: true,
    },
  ];

  for (const fr of footerRows) {
    const r = ws.getRow(rowIdx);
    r.getCell(firstCol).value = fr.label;
    styleBody(r.getCell(firstCol), "left");
    if (fr.amount !== undefined) {
      moneyCell(r.getCell(amountCol), fr.amount, fr.double);
    }
    if (fr.double) {
      for (let c = firstCol; c <= lastCol; c++) {
        r.getCell(c).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
      }
    }
    rowIdx++;
  }

  rowIdx += 2;

  if (report.years.length > 0) {
    const chart = periodWiseMaturityBarChartPng(
      report.years.map((y) => ({ year: y.year, total: y.amount.toNumber() })),
      { width: 540, height: 320, colors: report.chartColors },
    );
    embedChart(wb, ws, chart, firstCol - 1, rowIdx - 1);
    rowIdx += Math.ceil(chart.height / 18) + 2;
  }

  writeLoansComparison(ws, report, rowIdx);
  return wb;
}

function writeLoansComparison(ws: ExcelJS.Worksheet, report: ScheduleC4Report, startRow: number): void {
  const cmp = report.loansComparison;
  if (!cmp) return;

  const labelCol = 2;
  const amountCol = 3;
  let rowIdx = startRow;

  const title = ws.getRow(rowIdx);
  title.getCell(labelCol).value = "Loans to Members";
  title.getCell(amountCol).value = "Rs.";
  styleHeader(title.getCell(labelCol));
  styleHeader(title.getCell(amountCol));
  title.getCell(labelCol).alignment = { horizontal: "left", vertical: "middle" };
  title.getCell(amountCol).alignment = { horizontal: "right", vertical: "middle" };
  rowIdx++;

  for (const row of [
    { label: `As at ${cmp.asAtLabel}`, amount: cmp.asAtAmount.toNumber() },
    { label: `As at ${cmp.compareLabel}`, amount: cmp.compareAmount.toNumber() },
  ]) {
    const r = ws.getRow(rowIdx);
    r.getCell(labelCol).value = row.label;
    styleBody(r.getCell(labelCol), "left");
    comparisonAmountCell(r.getCell(amountCol), row.amount);
    r.getCell(amountCol).border = TABLE_BORDER;
    rowIdx++;
  }

  const change = ws.getRow(rowIdx);
  change.getCell(labelCol).value = cmp.direction;
  change.getCell(labelCol).font = { bold: true };
  styleBody(change.getCell(labelCol), "left");
  comparisonAmountCell(change.getCell(amountCol), cmp.difference.toNumber(), true);
  for (const col of [labelCol, amountCol]) {
    change.getCell(col).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
}

function comparisonAmountCell(cell: ExcelJS.Cell, value: number, bold = false): void {
  moneyCell(cell, Math.round(value), bold);
  cell.numFmt = "#,##0";
}

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 9 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

function styleBody(cell: ExcelJS.Cell, align: "left" | "right"): void {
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
