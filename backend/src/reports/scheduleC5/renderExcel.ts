import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { pieChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  THIN,
  embedChart,
  moneyCell,
  pctCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import type { ScheduleC5Report } from "./types.js";

const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };

export async function renderScheduleC5ExcelBuffer(report: ScheduleC5Report): Promise<Buffer> {
  const data = await buildWorkbook(report).xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export async function renderScheduleC5Excel(
  report: ScheduleC5Report,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC5Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("FD by Institution", { pageSetup: PAGE_SETUP });

  const firstCol = 2;
  const amountCol = 3;
  const pctCol = 4;
  const rating1Col = 5;
  const rating2Col = 6;
  const lastCol = rating2Col;

  ws.getColumn(firstCol).width = 28;
  ws.getColumn(amountCol).width = 18;
  ws.getColumn(pctCol).width = 14;
  ws.getColumn(rating1Col).width = 14;
  ws.getColumn(rating2Col).width = 14;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, lastCol, {
    scheduleLabel: report.scheduleLabel,
  });

  let rowIdx = headerRow;
  const h = ws.getRow(rowIdx);
  h.height = 22;
  h.getCell(firstCol).value = "Name of Institution";
  h.getCell(amountCol).value = "Amount (Rs.)";
  h.getCell(pctCol).value = "% of Total";
  h.getCell(rating1Col).value = report.ratingPeriod1Label || "Rating (1)";
  h.getCell(rating2Col).value = report.ratingPeriod2Label || "Rating (2)";
  for (let c = firstCol; c <= lastCol; c++) styleHeader(h.getCell(c));
  rowIdx++;

  const dataStartRow = rowIdx;
  const amountLetter = colLetter(amountCol);
  const totalRowNum = dataStartRow + report.rows.length;

  for (const row of report.rows) {
    const r = ws.getRow(rowIdx);
    r.getCell(firstCol).value = row.institution;
    styleBody(r.getCell(firstCol), "left");
    moneyCell(r.getCell(amountCol), row.amount.toNumber());
    pctCell(r.getCell(pctCol), row.share);
    r.getCell(rating1Col).value = row.ratingPeriod1 ?? "";
    r.getCell(rating2Col).value = row.ratingPeriod2 ?? "";
    styleBody(r.getCell(rating1Col), "center");
    styleBody(r.getCell(rating2Col), "center");
    rowIdx++;
  }

  const totalRow = ws.getRow(rowIdx);
  totalRow.getCell(firstCol).value = "Total";
  totalRow.getCell(firstCol).font = { bold: true };
  styleBody(totalRow.getCell(firstCol), "left");
  totalRow.getCell(amountCol).value = {
    formula: `SUM(${amountLetter}${dataStartRow}:${amountLetter}${totalRowNum - 1})`,
  };
  totalRow.getCell(amountCol).numFmt = "#,##0.00";
  totalRow.getCell(amountCol).font = { bold: true };
  totalRow.getCell(pctCol).value = 1;
  totalRow.getCell(pctCol).numFmt = "0.00%";
  totalRow.getCell(pctCol).font = { bold: true };
  for (let c = firstCol; c <= lastCol; c++) {
    totalRow.getCell(c).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
  rowIdx += 2;

  if (report.rows.length > 0) {
    const chart = pieChartPng(
      report.rows.map((r) => ({ label: r.institution, value: r.amount.toNumber() })),
      {
        width: 520,
        height: 300,
        title: `Fixed Deposits by Institution — ${report.asAtLabel}`,
        colors: report.chartColors,
      },
    );
    embedChart(wb, ws, chart, firstCol - 1, rowIdx - 1);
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

export function describeScheduleC5(report: ScheduleC5Report): string {
  return [
    report.entity,
    report.title,
    report.scheduleLabel,
    `Institutions: ${report.rows.length} | Total FDs: ${formatMoney(report.grandTotal)}`,
  ].join("\n");
}
