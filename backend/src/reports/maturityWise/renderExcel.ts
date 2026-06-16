import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import type { MaturityWiseReport } from "./types.js";

const NUM_FMT = "#,##0.00";
const THIN = { style: "thin" as const };
const BLUE = "FF1F4E78";

export async function renderMaturityWiseExcel(
  report: MaturityWiseReport,
  outputPath: string,
): Promise<void> {
  const wb = buildMaturityWiseWorkbook(report);
  await wb.xlsx.writeFile(outputPath);
}

/** Render the report to an in-memory .xlsx buffer (for HTTP download). */
export async function renderMaturityWiseExcelBuffer(
  report: MaturityWiseReport,
): Promise<Buffer> {
  const wb = buildMaturityWiseWorkbook(report);
  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export function buildMaturityWiseWorkbook(report: MaturityWiseReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Maturity Date wise", {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // A=FILE NO, B=INSTITUTION, C=TYPE, D=AMOUNT, E=INT RATE, F=PERIOD,
  // G=START, H=MATURITY, I=YEAR, J=YEAR SUBTOTAL
  ws.getColumn(1).width = 8;
  ws.getColumn(2).width = 20;
  ws.getColumn(3).width = 16;
  ws.getColumn(4).width = 18;
  ws.getColumn(5).width = 10;
  ws.getColumn(6).width = 10;
  ws.getColumn(7).width = 13;
  ws.getColumn(8).width = 13;
  ws.getColumn(9).width = 8;
  ws.getColumn(10).width = 20;

  ws.mergeCells("A1:J1");
  ws.getCell("A1").value = report.entity;
  ws.getCell("A1").alignment = { horizontal: "center" };
  ws.getCell("A1").font = { bold: true, size: 12 };

  ws.mergeCells("A2:J2");
  ws.getCell("A2").value = report.title;
  ws.getCell("A2").alignment = { horizontal: "center" };
  ws.getCell("A2").font = { bold: true };

  ws.mergeCells("A3:J3");
  ws.getCell("A3").value = report.subtitle;
  ws.getCell("A3").alignment = { horizontal: "center" };
  ws.getCell("A3").font = { bold: true, underline: true };

  // Header rows (5-6).
  const headers1 = ["FILE", "NAME OF", "TYPE OF", "      AMOUNT", "INT.", " PERIOD", "START ", " MATURITY", "", ""];
  const headers2 = ["NO", "INSTITUTION", "INVESTMENT", "         (Rs)", "RATE (%)", "", "DATE", "  DATE", "", ""];
  const hr1 = ws.getRow(5);
  const hr2 = ws.getRow(6);
  headers1.forEach((h, i) => (hr1.getCell(i + 1).value = h));
  headers2.forEach((h, i) => (hr2.getCell(i + 1).value = h));
  hr1.font = { bold: true };
  hr2.font = { bold: true };
  for (let c = 1; c <= 8; c++) {
    hr1.getCell(c).border = { top: THIN, left: THIN, right: THIN };
    hr2.getCell(c).border = { bottom: THIN, left: THIN, right: THIN };
  }

  let r = 7;
  for (const group of report.groups) {
    const groupStart = r;
    for (const row of group.rows) {
      const rr = ws.getRow(r);
      rr.getCell(1).value = Number(row.fileNo) || row.fileNo;
      rr.getCell(2).value = row.institution;
      rr.getCell(3).value = row.type;
      rr.getCell(4).value = row.amount.toNumber();
      rr.getCell(4).numFmt = NUM_FMT;
      if (row.interestRate !== undefined) rr.getCell(5).value = row.interestRate;
      rr.getCell(6).value = row.period ?? "";
      if (row.startDate) rr.getCell(7).value = formatDate(row.startDate);
      rr.getCell(8).value = formatDate(row.maturityDate);
      r++;
    }
    const groupEnd = r - 1;

    // Year + subtotal block on the right, merged across the group's rows.
    if (groupEnd >= groupStart) {
      ws.mergeCells(groupStart, 9, groupEnd, 9);
      ws.mergeCells(groupStart, 10, groupEnd, 10);
    }
    const yearCell = ws.getCell(groupStart, 9);
    yearCell.value = group.year;
    yearCell.alignment = { vertical: "middle", horizontal: "center" };
    yearCell.font = { bold: true };

    const subCell = ws.getCell(groupStart, 10);
    subCell.value = group.subtotal.toNumber();
    subCell.numFmt = NUM_FMT;
    subCell.alignment = { vertical: "middle", horizontal: "right" };
    subCell.font = { bold: true };

    // Blue separator line under each year group.
    for (let c = 1; c <= 10; c++) {
      ws.getCell(groupEnd, c).border = { bottom: { style: "thin", color: { argb: BLUE } } };
    }
  }

  // Footer summary rows.
  r += 1;
  writeFooterRow(ws, r++, "", report.footer.subtotal, true);
  if (report.footer.savings) writeFooterRow(ws, r++, "Savings A/C - DFCC BANK", report.footer.savings, false);
  if (report.footer.loans) writeFooterRow(ws, r++, "Loans to Members", report.footer.loans, false);
  if (report.footer.totalPortfolio) writeFooterRow(ws, r++, "Total Portfolio", report.footer.totalPortfolio, true);

  // Coupon-rate note (read from the uploaded master, not hardcoded).
  if (report.couponNotes.length > 0) {
    r += 2;
    ws.getCell(r++, 2).value = "Note :- All Tresury Bond Coupon Rates will be";
    for (const note of report.couponNotes) {
      const rate = note.rate !== undefined ? `  @ ${note.rate}` : "";
      ws.getCell(r++, 3).value = `${note.fromText} to ${note.toText}${rate}`;
    }
  }

  // Page marker.
  ws.getCell(r + 1, 10).value = `Page - ${report.pageNumber}`;

  return wb;
}

function writeFooterRow(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  label: string,
  amount: import("../../core/money.js").Money,
  bold: boolean,
): void {
  const row = ws.getRow(rowIdx);
  if (label) row.getCell(2).value = label;
  const amt = row.getCell(4);
  amt.value = amount.toNumber();
  amt.numFmt = NUM_FMT;
  if (bold) {
    row.getCell(2).font = { bold: true };
    amt.font = { bold: true };
  }
}

export function describeMaturityWise(report: MaturityWiseReport): string {
  const lines = [
    report.entity,
    report.title,
    report.subtitle,
    `${report.scheduleLabel}  |  Page ${report.pageNumber}`,
    "",
    "Year subtotals:",
  ];
  for (const g of report.groups) {
    lines.push(`  ${g.year}: ${formatMoney(g.subtotal).padStart(22)}  (${g.rows.length} holdings)`);
  }
  lines.push("");
  lines.push(`  Subtotal (Total Investments): ${formatMoney(report.footer.subtotal)}`);
  if (report.footer.savings) lines.push(`  Savings A/C - DFCC BANK:      ${formatMoney(report.footer.savings)}`);
  if (report.footer.loans) lines.push(`  Loans to Members:             ${formatMoney(report.footer.loans)}`);
  if (report.footer.totalPortfolio)
    lines.push(`  Total Portfolio:              ${formatMoney(report.footer.totalPortfolio)}`);
  return lines.join("\n");
}
