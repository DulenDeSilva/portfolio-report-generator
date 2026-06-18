import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { pieChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  embedChart,
  moneyCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import { FOOTER_LABELS } from "../shared/formatting.js";
import { rateBandLabel } from "../shared/rates.js";
import type { C2iRateRow, ScheduleC2iReport } from "./types.js";

export async function renderScheduleC2iExcelBuffer(report: ScheduleC2iReport): Promise<Buffer> {
  const wb = buildWorkbook(report);
  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export async function renderScheduleC2iExcel(
  report: ScheduleC2iReport,
  outputPath: string,
): Promise<void> {
  const wb = buildWorkbook(report);
  await wb.xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC2iReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  writeRateWiseSheet(wb, report);
  writeTypeWiseSheet(wb, report);
  return wb;
}

function writeRateWiseSheet(wb: ExcelJS.Workbook, report: ScheduleC2iReport): void {
  const ws = wb.addWorksheet("Rate Wise", { pageSetup: PAGE_SETUP });
  const lastCol = 2 + report.maturityYears.length;
  const headerRow = writeTitleBlock(ws, report.entity, report.title, lastCol, {
    subtitle: report.subtitle,
    scheduleLabel: report.scheduleLabel,
  });

  const hr = ws.getRow(headerRow);
  hr.getCell(2).value = "Interest Rate";
  hr.getCell(3).value = "Total Invested";
  report.maturityYears.forEach((y, i) => {
    hr.getCell(4 + i).value = y;
  });
  hr.font = { bold: true };

  let r = headerRow + 1;
  for (const row of report.rateWise) {
    writeMatrixRow(ws, r++, row.rateBand, row.total.toNumber(), row.byYear, report.maturityYears);
  }
  if (!report.savings.amount.isZero()) {
    writeMatrixRow(
      ws,
      r++,
      FOOTER_LABELS.savings,
      report.savings.amount.toNumber(),
      report.savings.byYear,
      report.maturityYears,
    );
  }
  if (!report.loans.isZero()) {
    const row = ws.getRow(r++);
    row.getCell(2).value = FOOTER_LABELS.loans;
    moneyCell(row.getCell(3), report.loans.toNumber());
    report.maturityYears.forEach((_, i) => {
      row.getCell(4 + i).value = report.loansLabel;
    });
  }

  const gt = ws.getRow(r++);
  gt.getCell(2).value = "Grand Total";
  gt.font = { bold: true };
  moneyCell(gt.getCell(3), report.grandTotal.toNumber(), true);
  report.maturityYears.forEach((year, i) => {
    const cell = report.columnTotals.find((c) => c.year === year);
    if (cell) moneyCell(gt.getCell(4 + i), cell.amount.toNumber(), true);
  });

  r += 2;
  const png = pieChartPng(
    report.pieGrouped.map((s) => ({ label: s.label, value: s.amount.toNumber() })),
    { title: "Portfolio by Interest Rate", width: 460 },
  );
  embedChart(wb, ws, png, 1, r);

  ws.getCell(r + 18, lastCol).value = `Page - ${report.pageNumber}`;
}

function writeTypeWiseSheet(wb: ExcelJS.Workbook, report: ScheduleC2iReport): void {
  const ws = wb.addWorksheet("Type Wise", { pageSetup: PAGE_SETUP });
  const lastCol = 2 + report.maturityYears.length;
  const headerRow = writeTitleBlock(ws, report.entity, report.title, lastCol, {
    subtitle: "Type of investment",
    scheduleLabel: report.scheduleLabel,
  });

  const hr = ws.getRow(headerRow);
  hr.getCell(2).value = "Type of investment";
  hr.getCell(3).value = "Total Amount";
  hr.getCell(4).value = "Rate of Interest";
  report.maturityYears.forEach((y, i) => {
    hr.getCell(5 + i).value = y;
  });
  hr.font = { bold: true };

  let r = headerRow + 1;
  for (const section of report.typeSections) {
    let first = true;
    for (const row of section.rows) {
      const line = ws.getRow(r++);
      if (first) {
        line.getCell(2).value = section.label;
        first = false;
      }
      moneyCell(line.getCell(3), row.total.toNumber());
      line.getCell(4).value = row.rateBand;
      report.maturityYears.forEach((year, i) => {
        const cell = row.byYear.find((c) => c.year === year);
        if (cell) moneyCell(line.getCell(5 + i), cell.amount.toNumber());
      });
    }
    const sub = ws.getRow(r++);
    moneyCell(sub.getCell(3), section.subtotal.toNumber(), true);
    report.maturityYears.forEach((year, i) => {
      const cell = section.byYear.find((c) => c.year === year);
      if (cell) moneyCell(sub.getCell(5 + i), cell.amount.toNumber(), true);
    });
    r++;
  }

  if (!report.loans.isZero()) {
    const row = ws.getRow(r++);
    row.getCell(2).value = FOOTER_LABELS.loans;
    moneyCell(row.getCell(3), report.loans.toNumber());
    row.getCell(4).value = rateBandLabel(report.loansRate);
    report.maturityYears.forEach((_, i) => {
      row.getCell(5 + i).value = report.loansLabel;
    });
  }
  if (!report.savings.amount.isZero()) {
    writeMatrixRow(
      ws,
      r++,
      FOOTER_LABELS.savings,
      report.savings.amount.toNumber(),
      report.savings.byYear,
      report.maturityYears,
      2,
      3,
    );
  }

  const total = ws.getRow(r++);
  total.getCell(2).value = "TOTAL";
  total.font = { bold: true };
  moneyCell(total.getCell(3), report.grandTotal.toNumber(), true);
}

function writeMatrixRow(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  label: string,
  total: number,
  byYear: C2iRateRow["byYear"],
  years: number[],
  labelCol = 2,
  totalCol = 3,
  yearStartCol = 4,
): void {
  const row = ws.getRow(rowIdx);
  row.getCell(labelCol).value = label;
  moneyCell(row.getCell(totalCol), total);
  years.forEach((year, i) => {
    const cell = byYear.find((c) => c.year === year);
    if (cell) moneyCell(row.getCell(yearStartCol + i), cell.amount.toNumber());
  });
}

export function describeScheduleC2i(report: ScheduleC2iReport): string {
  return [
    report.entity,
    report.title,
    report.subtitle,
    `${report.scheduleLabel} | Page ${report.pageNumber}`,
    `Grand total: ${formatMoney(report.grandTotal)}`,
    `Rate bands: ${report.rateWise.length}`,
  ].join("\n");
}
