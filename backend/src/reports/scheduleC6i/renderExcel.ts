import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { debentureMaturitiesBarChartPng } from "../shared/chartImage.js";
import { formatDate } from "../shared/dates.js";
import {
  PAGE_SETUP,
  THIN,
  embedChart,
  moneyCell,
  rateCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import type { ScheduleC6iReport } from "./types.js";

const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };

export async function renderScheduleC6iExcelBuffer(report: ScheduleC6iReport): Promise<Buffer> {
  const data = await buildWorkbook(report).xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export async function renderScheduleC6iExcel(
  report: ScheduleC6iReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC6iReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Debenture Maturities", { pageSetup: PAGE_SETUP });

  const fileCol = 2;
  const instCol = 3;
  const rateCol = 4;
  const periodCol = 5;
  const matCol = 6;
  const amountCol = 7;
  const totalCol = 8;
  const lastCol = totalCol;

  ws.getColumn(fileCol).width = 10;
  ws.getColumn(instCol).width = 24;
  ws.getColumn(rateCol).width = 12;
  ws.getColumn(periodCol).width = 12;
  ws.getColumn(matCol).width = 14;
  ws.getColumn(amountCol).width = 16;
  ws.getColumn(totalCol).width = 16;

  let rowIdx = writeTitleBlock(ws, report.entity, report.title, lastCol, {
    scheduleLabel: report.scheduleLabel,
  });

  const h = ws.getRow(rowIdx);
  h.height = 28;
  h.getCell(fileCol).value = "File No.";
  h.getCell(instCol).value = "Name of Institution";
  h.getCell(rateCol).value = "Interest Rate %";
  h.getCell(periodCol).value = "Period";
  h.getCell(matCol).value = "Maturity Date";
  h.getCell(amountCol).value = "Amount (Rs.)";
  h.getCell(totalCol).value = "Total (Rs.)";
  for (let c = fileCol; c <= lastCol; c++) styleHeader(h.getCell(c));
  rowIdx++;

  const dataStartRow = rowIdx;
  const amountLetter = colLetter(amountCol);

  for (const row of report.rows) {
    const r = ws.getRow(rowIdx);
    r.getCell(fileCol).value = row.fileNo;
    styleBody(r.getCell(fileCol), "center");
    r.getCell(instCol).value = row.institution;
    styleBody(r.getCell(instCol), "left");
    rateCell(r.getCell(rateCol), row.interestRate);
    r.getCell(periodCol).value = row.period ?? "";
    styleBody(r.getCell(periodCol), "center");
    r.getCell(matCol).value = formatDate(row.maturityDate);
    styleBody(r.getCell(matCol), "center");
    moneyCell(r.getCell(amountCol), row.amount.toNumber());
    if (row.yearSubtotal) {
      moneyCell(r.getCell(totalCol), row.yearSubtotal.toNumber());
    } else {
      styleBody(r.getCell(totalCol), "right");
    }
    rowIdx++;
  }

  const dataEndRow = rowIdx - 1;
  const totalRow = ws.getRow(rowIdx);
  totalRow.getCell(instCol).value = "Grand Total";
  totalRow.getCell(instCol).font = { bold: true };
  styleBody(totalRow.getCell(instCol), "left");
  totalRow.getCell(totalCol).value = {
    formula: `SUM(${amountLetter}${dataStartRow}:${amountLetter}${dataEndRow})`,
  };
  totalRow.getCell(totalCol).numFmt = "#,##0.00";
  totalRow.getCell(totalCol).font = { bold: true };
  for (let c = fileCol; c <= lastCol; c++) {
    totalRow.getCell(c).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
  rowIdx += 2;

  if (report.years.length > 0) {
    const chart = debentureMaturitiesBarChartPng(
      report.years.map((y) => ({ year: y.year, total: y.amount.toNumber() })),
      { width: 560, height: 340, colors: report.chartColors },
    );
    embedChart(wb, ws, chart, fileCol - 1, rowIdx - 1);
  }

  return wb;
}

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 9 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

function styleBody(cell: ExcelJS.Cell, align: "left" | "right" | "center"): void {
  cell.alignment = { horizontal: align, vertical: "middle" };
  cell.border = TABLE_BORDER;
}

function colLetter(col: number): string {
  return String.fromCharCode(64 + col);
}

export function describeScheduleC6i(report: ScheduleC6iReport): string {
  return [
    report.entity,
    report.title,
    report.scheduleLabel,
    `Debentures: ${report.rows.length} | Years: ${report.years.length} | Total: ${formatMoney(report.grandTotal)}`,
  ].join("\n");
}
