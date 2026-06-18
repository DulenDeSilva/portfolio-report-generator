import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import { barChartPng, pieChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  PAGE_SETUP_A4_LANDSCAPE,
  embedChart,
  moneyCell,
  rateCell,
} from "../shared/excelStyle.js";
import { pieGroupLabel } from "../shared/rates.js";
import type { C2iMaturityColumn, C2iRateRow, ScheduleC2iReport } from "./types.js";

const LOANS_LABEL = "Loans to members";
const SAVINGS_LABEL = "Savings A/C";

export async function renderScheduleC2iExcelBuffer(report: ScheduleC2iReport): Promise<Buffer> {
  const wb = buildWorkbook(report);
  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export async function renderScheduleC2iExcel(
  report: ScheduleC2iReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC2iReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  writeSheet1(wb, report);
  writeCalculationSheet(wb, report, "calculation sheet", "calculation");
  writeCalculationSheet(wb, report, "Calculation ", "master");
  writeSheet2(wb, report);
  writePieChartSheet(wb, report);
  return wb;
}

function yearStartCol(): number {
  return 5;
}

function loansCol(report: ScheduleC2iReport): number {
  return yearStartCol() + report.maturityYears.length;
}

function lastDataCol(report: ScheduleC2iReport): number {
  return loansCol(report);
}

function writeEntityTitle(
  ws: ExcelJS.Worksheet,
  report: ScheduleC2iReport,
  title: string,
  lastCol: number,
  subtitle?: string,
): number {
  const colLetter = columnLetter(lastCol);
  ws.mergeCells(`B1:${colLetter}1`);
  ws.getCell("B1").value = report.entity;
  ws.getCell("B1").alignment = { horizontal: "center" };
  ws.getCell("B1").font = { bold: true, size: 12 };

  ws.mergeCells(`B2:${colLetter}2`);
  ws.getCell("B2").value = title;
  ws.getCell("B2").alignment = { horizontal: "center" };
  ws.getCell("B2").font = { bold: true };

  let row = 3;
  if (subtitle) {
    ws.mergeCells(`B3:${colLetter}3`);
    ws.getCell("B3").value = subtitle;
    ws.getCell("B3").alignment = { horizontal: "center" };
    ws.getCell("B3").font = { bold: true };
    row = 4;
  }

  ws.getCell(1, lastCol).value = report.scheduleLabel;
  ws.getCell(1, lastCol).alignment = { horizontal: "right" };
  ws.getCell(1, lastCol).font = { bold: true };
  return row + 1;
}

/** Sheet1 — type of investment × rate band × maturity year. */
function writeSheet1(wb: ExcelJS.Workbook, report: ScheduleC2iReport): void {
  const ws = wb.addWorksheet("Sheet1", { pageSetup: PAGE_SETUP_A4_LANDSCAPE });
  const lastCol = lastDataCol(report);
  const headerRow = writeEntityTitle(ws, report, report.sheet1Title, lastCol);

  const h4 = ws.getRow(headerRow);
  h4.getCell(2).value = "Type of";
  h4.getCell(3).value = "Total";
  h4.getCell(4).value = "Rate of";
  report.maturityYears.forEach((y, i) => {
    h4.getCell(yearStartCol() + i).value = "Maturing in";
  });
  h4.font = { bold: true };

  const h5 = ws.getRow(headerRow + 1);
  h5.getCell(2).value = "investment";
  h5.getCell(3).value = "Amount";
  h5.getCell(4).value = "Interest";
  report.maturityYears.forEach((y, i) => {
    h5.getCell(yearStartCol() + i).value = y;
  });
  h5.font = { bold: true };

  let r = headerRow + 2;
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
      writeYearAmounts(line, row.byYear, report.maturityYears);
    }
    const sub = ws.getRow(r++);
    moneyCell(sub.getCell(3), section.subtotal.toNumber(), true);
    writeYearAmounts(sub, section.byYear, report.maturityYears, true);
    r++;
  }

  if (!report.loans.isZero()) {
    const row = ws.getRow(r++);
    row.getCell(2).value = LOANS_LABEL;
    moneyCell(row.getCell(3), report.loans.toNumber());
    row.getCell(4).value = report.savings.displayRateBand;
    report.maturityYears.forEach((_, i) => {
      row.getCell(yearStartCol() + i).value = report.loansLabel;
    });
  }

  if (!report.savings.amount.isZero()) {
    const row = ws.getRow(r++);
    row.getCell(2).value = SAVINGS_LABEL;
    moneyCell(row.getCell(3), report.savings.amount.toNumber());
    row.getCell(4).value = report.savings.displayRateBand;
    writeYearAmounts(row, report.savings.byYear, report.maturityYears);
  }

  const total = ws.getRow(r++);
  total.getCell(2).value = "TOTAL";
  total.font = { bold: true };
  moneyCell(total.getCell(3), report.grandTotal.toNumber(), true);
  writeYearAmounts(total, report.columnTotals, report.maturityYears, true);

  ws.getCell(r + 2, lastCol - 1).value = "Page -";
  ws.getCell(r + 2, lastCol).value = report.pageNumbers.sheet1;
}

/** Sheet2 — rate-wise matrix with loans amount in the side column. */
function writeSheet2(wb: ExcelJS.Workbook, report: ScheduleC2iReport): void {
  const ws = wb.addWorksheet("Sheet2", { pageSetup: PAGE_SETUP_A4_LANDSCAPE });
  const lastCol = lastDataCol(report);
  const headerRow = writeEntityTitle(ws, report, report.portfolioTitle, lastCol, report.subtitle);

  const h5 = ws.getRow(headerRow);
  report.maturityYears.forEach((_, i) => {
    ws.getRow(headerRow - 1).getCell(yearStartCol() + i).value = "Maturing in";
  });
  ws.getRow(headerRow - 1).font = { bold: true };

  const h6 = ws.getRow(headerRow + 1);
  h6.getCell(2).value = "Interest Rate";
  h6.getCell(3).value = "Total Invested";
  report.maturityYears.forEach((y, i) => {
    h6.getCell(yearStartCol() + i).value = y;
  });
  h6.font = { bold: true };

  let r = headerRow + 2;
  const displayBand = report.savings.displayRateBand;
  for (const row of report.rateWiseDisplay) {
    const line = ws.getRow(r);
    line.getCell(2).value = row.rateBand;
    moneyCell(line.getCell(3), row.total.toNumber());
    writeYearAmounts(line, row.byYear, report.maturityYears);
    if (row.rateBand === displayBand && !report.loans.isZero()) {
      line.getCell(loansCol(report)).value = "Loans to Members";
      moneyCell(ws.getCell(r + 1, loansCol(report)), report.loans.toNumber());
    }
    r++;
  }

  r++;
  const gt = ws.getRow(r);
  gt.getCell(2).value = "Grand Total";
  gt.font = { bold: true };
  moneyCell(gt.getCell(3), report.grandTotal.toNumber(), true);
  writeYearAmounts(gt, report.columnTotals, report.maturityYears, true);
  if (!report.loans.isZero()) {
    moneyCell(gt.getCell(loansCol(report)), report.loans.toNumber(), true);
  }

  ws.getCell(r + 8, lastCol).value = `Page - ${report.pageNumbers.sheet2}`;
}

/** Pie Chart - pg 21 — fine rate table, grouped bands, embedded chart. */
function writePieChartSheet(wb: ExcelJS.Workbook, report: ScheduleC2iReport): void {
  const ws = wb.addWorksheet("Pie Chart - pg 21", { pageSetup: PAGE_SETUP });
  ws.getCell(13, 1).value = report.scheduleLabel;
  ws.getCell(13, 1).font = { bold: true };

  ws.mergeCells("B3:C3");
  ws.getCell("B3").value = report.entity;
  ws.getCell("B3").font = { bold: true, size: 12 };
  ws.mergeCells("B4:C4");
  ws.getCell("B4").value = report.title;
  ws.getCell("B4").font = { bold: true };
  ws.mergeCells("B5:C5");
  ws.getCell("B5").value = report.subtitle;
  ws.getCell("B5").font = { bold: true, underline: true };

  ws.getRow(7).getCell(2).value = "Interest Rate";
  ws.getRow(7).getCell(3).value = "Total Investments - Rs.";
  ws.getRow(7).getCell(13).value = "Rs.";
  ws.getRow(7).font = { bold: true };

  const groupedByFine = new Map(
    report.pieGrouped.map((g) => [g.label, g.amount] as const),
  );
  let r = 8;
  for (const slice of report.pieFine) {
    const row = ws.getRow(r++);
    row.getCell(2).value = slice.label;
    moneyCell(row.getCell(3), slice.amount.toNumber());
    row.getCell(11).value = slice.share;
    row.getCell(11).numFmt = "0.00%";

    const floor = Number(slice.label.split("%")[0]);
    const groupLabel = pieGroupLabel(floor);
    if (groupLabel) {
      row.getCell(13).value = groupLabel;
      const groupedAmount = groupedByFine.get(groupLabel);
      if (groupedAmount) moneyCell(row.getCell(14), groupedAmount.toNumber());
    }
  }

  const gt = ws.getRow(r);
  gt.getCell(2).value = "Grand Total";
  gt.font = { bold: true };
  moneyCell(gt.getCell(3), report.grandTotal.toNumber(), true);
  gt.getCell(11).value = 1;
  gt.getCell(11).numFmt = "0.00%";

  const png = barChartPng(
    report.pieFine.map((s) => ({ label: s.label, value: s.amount.toNumber() })),
    { title: "Total Investments", width: 520, height: 300 },
  );
  embedChart(wb, ws, png, 1, r + 2);

  ws.getCell(50, 14).value = `Page - ${report.pageNumbers.pieChart}`;
}

function writeCalculationSheet(
  wb: ExcelJS.Workbook,
  report: ScheduleC2iReport,
  sheetName: string,
  layout: "calculation" | "master",
): void {
  const ws = wb.addWorksheet(sheetName, { pageSetup: PAGE_SETUP });
  const pageNo =
    layout === "calculation" ? report.pageNumbers.calculationSheet : report.pageNumbers.calculation;
  const subtotalCol = layout === "calculation" ? 12 : 13;
  const rateCol = layout === "calculation" ? 7 : 8;
  const periodCol = layout === "calculation" ? 8 : 9;
  const couponCol = layout === "calculation" ? 9 : 10;
  const startCol = layout === "calculation" ? 10 : 11;
  const maturityCol = layout === "calculation" ? 11 : 12;
  const lastDataCol = subtotalCol;

  if (layout === "calculation") {
    ws.getCell(10, 1).value = report.scheduleLabel;
    ws.getCell(1, 2).value = report.entity;
    ws.getCell(2, 1).value = report.portfolioTitle;
  } else {
    ws.getCell(1, 10).value = "Schedule - B";
    ws.getCell(2, 1).value = report.entity;
    ws.getCell(3, 1).value = report.portfolioTitle;
  }

  const h1 = ws.getRow(5);
  if (layout === "calculation") {
    h1.getCell(1).value = "FILE";
    h1.getCell(2).value = "NAME OF";
    h1.getCell(3).value = "TYPE OF";
    h1.getCell(4).value = "AMOUNT";
    h1.getCell(6).value = "TOTAL";
    h1.getCell(7).value = "INT.";
    h1.getCell(8).value = "PERIOD";
    h1.getCell(9).value = "COUPON";
    h1.getCell(10).value = "START";
    h1.getCell(11).value = "MATURITY";
  } else {
    ["FILE", "NAME OF", "TYPE OF", "AMOUNT", "", "TOTAL", "TOTAL", "INT.", "PERIOD", "COUPON", "START", "MATURITY"].forEach(
      (label, i) => {
        if (label) h1.getCell(i + 1).value = label;
      },
    );
  }
  h1.font = { bold: true };

  const h2 = ws.getRow(6);
  if (layout === "calculation") {
    h2.getCell(1).value = "NO.";
    h2.getCell(2).value = "INSTITUTION";
    h2.getCell(3).value = "INVESTMENT";
    h2.getCell(4).value = "(Rs)";
    h2.getCell(7).value = "RATE (%)";
    h2.getCell(9).value = "RATE (%)";
    h2.getCell(10).value = "DATE";
    h2.getCell(11).value = "DATE";
  } else {
    ["NO.", "INSTITUTION", "INVESTMENT", "(Rs)", "", "(Rs)", "", "RATE (%)", "", "RATE (%)", "DATE", "DATE"].forEach(
      (label, i) => {
        if (label) h2.getCell(i + 1).value = label;
      },
    );
  }
  h2.font = { bold: true };

  const startRow = 7;
  let bandStart = startRow;
  for (let i = 0; i < report.calculationRows.length; i++) {
    const row = report.calculationRows[i];
    const r = startRow + i;
    const line = ws.getRow(r);
    if (row.fileNo) line.getCell(1).value = Number(row.fileNo) || row.fileNo;
    line.getCell(2).value = row.institution;
    if (row.type) line.getCell(3).value = row.type;
    moneyCell(line.getCell(4), row.amount.toNumber());
    if (row.interestRate !== undefined) rateCell(line.getCell(rateCol), row.interestRate);
    if (row.period) line.getCell(periodCol).value = row.period;
    if (row.couponRate !== undefined) line.getCell(couponCol).value = row.couponRate;
    if (row.startDate) line.getCell(startCol).value = formatDate(row.startDate);
    if (row.maturityDate) line.getCell(maturityCol).value = formatDate(row.maturityDate);

    if (row.bandSubtotal) {
      const bandEnd = r;
      if (bandEnd >= bandStart) {
        ws.mergeCells(bandStart, subtotalCol, bandEnd, subtotalCol);
        const subCell = ws.getCell(bandStart, subtotalCol);
        moneyCell(subCell, row.bandSubtotal.toNumber(), true);
        subCell.alignment = { vertical: "middle", horizontal: "right" };
      }
      for (let c = 1; c <= lastDataCol; c++) {
        const cell = ws.getRow(bandEnd).getCell(c);
        cell.border = { ...cell.border, bottom: { style: "medium" } };
      }
      bandStart = bandEnd + 1;
    }
  }

  let footerRow = startRow + report.calculationRows.length + 2;
  if (layout === "master") {
    const totalRow = ws.getRow(footerRow);
    totalRow.getCell(2).value = "Total Portfolio";
    totalRow.font = { bold: true };
    moneyCell(totalRow.getCell(4), report.grandTotal.toNumber(), true);
    moneyCell(totalRow.getCell(subtotalCol), report.grandTotal.toNumber(), true);
    footerRow += 3;
    ws.getRow(footerRow).getCell(2).value =
      "* Note - Treasury Bonds coupon rate is 12.00% up to 31/12/2026";
    ws.getRow(footerRow + 1).getCell(2).value =
      "From 01/01/2027 Treasury Bond coupon rate is 9.00% till maturity.";
  }

  ws.getCell(footerRow + 2, subtotalCol).value = `Page - ${pageNo}`;
}

function writeYearAmounts(
  row: ExcelJS.Row,
  byYear: C2iMaturityColumn[],
  years: number[],
  bold = false,
): void {
  years.forEach((year, i) => {
    const cell = byYear.find((c) => c.year === year);
    const col = row.getCell(yearStartCol() + i);
    if (cell && !cell.amount.isZero()) {
      moneyCell(col, cell.amount.toNumber(), bold);
    } else {
      col.value = "-";
      col.alignment = { horizontal: "right" };
    }
  });
}

function columnLetter(col: number): string {
  let s = "";
  let n = col;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function describeScheduleC2i(report: ScheduleC2iReport): string {
  return [
    report.entity,
    report.portfolioTitle,
    report.subtitle,
    `${report.scheduleLabel} | Page ${report.pageNumber}`,
    `Grand total: ${formatMoney(report.grandTotal)}`,
    `Sheets: Sheet1, calculation sheet, Calculation , Sheet2, Pie Chart - pg 21`,
  ].join("\n");
}
